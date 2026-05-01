const { chromium } = require('playwright');
const fs = require('fs/promises');

const delay = (min = 1000, max = 3000) =>
  new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (max - min + 1)) + min));

function generateUsername() {
  return `user${Math.floor(100000 + Math.random() * 900000)}`;
}

function generatePassword(length = 14) {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '0123456789';
  const symbols = '!@#$%^&*()-_=+[]{};:,.?';
  const all = upper + lower + digits + symbols;

  const required = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
    symbols[Math.floor(Math.random() * symbols.length)],
  ];

  while (required.length < length) {
    required.push(all[Math.floor(Math.random() * all.length)]);
  }

  for (let i = required.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [required[i], required[j]] = [required[j], required[i]];
  }

  return required.join('');
}

async function getTempEmail(page) {
  await page.goto('https://temp-mail.io/en', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input#email, input[data-qa="mail"]', { timeout: 30000 });
  await delay();

  const email = await page.evaluate(() => {
    const input = document.querySelector('input#email') || document.querySelector('input[data-qa="mail"]');
    return input?.value?.trim() || '';
  });

  if (!email || !email.includes('@')) {
    throw new Error('Could not extract temporary email from temp-mail.io');
  }

  return email;
}

async function startWindsurfSignup(page, email, username, password) {
  await page.goto('https://codeium.com/windsurf', { waitUntil: 'domcontentloaded' });
  await delay();

  const signUpSelectors = [
    'a:has-text("Sign Up")',
    'button:has-text("Sign Up")',
    'a:has-text("Get Started")',
    'button:has-text("Get Started")',
    'a[href*="sign"]',
  ];

  let clicked = false;
  for (const selector of signUpSelectors) {
    const button = page.locator(selector).first();
    if (await button.count()) {
      await button.click({ timeout: 5000 });
      clicked = true;
      break;
    }
  }

  if (!clicked) {
    throw new Error('Could not find a Sign Up / Get Started button on Windsurf page');
  }

  await delay();

  await page.waitForLoadState('domcontentloaded');

  const emailField = page.locator('input[type="email"], input[name*="email" i]').first();
  const userField = page.locator('input[name*="user" i], input[name*="name" i], input[autocomplete="username"]').first();
  const passField = page.locator('input[type="password"], input[name*="pass" i]').first();

  await emailField.waitFor({ timeout: 30000 });
  await emailField.fill(email);
  await delay();

  if (await userField.count()) {
    await userField.fill(username);
    await delay();
  }

  await passField.fill(password);
  await delay();

  const submitButton = page
    .locator('button[type="submit"], button:has-text("Create"), button:has-text("Sign Up"), button:has-text("Continue")')
    .first();
  await submitButton.click();
}

async function getVerificationFromTempMail(page) {
  const deadline = Date.now() + 2 * 60 * 1000;
  while (Date.now() < deadline) {
    await page.bringToFront();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await delay(2000, 3500);

    const mailRow = page.locator('a[href*="/en/"], .message, .mail-item, tr').first();
    if (await mailRow.count()) {
      await mailRow.click({ timeout: 5000 }).catch(() => {});
      await delay();

      const bodyText = await page.locator('body').innerText();
      const codeMatch = bodyText.match(/\b(\d{4,8})\b/);
      const linkMatch = bodyText.match(/https?:\/\/[^\s"'<>]+/i);

      if (codeMatch || linkMatch) {
        return {
          code: codeMatch?.[1] || null,
          link: linkMatch?.[0] || null,
        };
      }
    }
  }

  throw new Error('No verification email/code received within 2 minutes.');
}

async function completeVerification(page, verification) {
  await page.bringToFront();
  await delay();

  if (verification.link) {
    await page.goto(verification.link, { waitUntil: 'domcontentloaded' });
    return;
  }

  if (verification.code) {
    const codeField = page.locator('input[name*="code" i], input[autocomplete="one-time-code"], input[type="tel"]').first();
    await codeField.waitFor({ timeout: 30000 });
    await codeField.fill(verification.code);

    const verifyButton = page
      .locator('button:has-text("Verify"), button:has-text("Continue"), button[type="submit"]')
      .first();
    await verifyButton.click();
    return;
  }

  throw new Error('Verification details missing (no code or link).');
}

async function saveCredentials(email, username, password) {
  const content = `## Windsurf Account Created ✅\n- **Email:** ${email}\n- **Password:** ${password}\n- **Username:** ${username}\n`;
  await fs.writeFile('windsurf_account.md', content, 'utf8');
  console.log('\n```md');
  console.log(content.trim());
  console.log('```\n');
}

(async () => {
  let browser;
  try {
    const username = generateUsername();
    const password = generatePassword(14);

    browser = await chromium.launch({ headless: false, slowMo: 100 });
    const context = await browser.newContext();

    const tempMailPage = await context.newPage();
    console.log('Step 1: Getting temp email...');
    const email = await getTempEmail(tempMailPage);
    console.log(`Temp email acquired: ${email}`);

    console.log('Step 2: Signing up on Windsurf...');
    const windsurfPage = await context.newPage();
    await startWindsurfSignup(windsurfPage, email, username, password);

    console.log('Step 3: Waiting for verification email...');
    const verification = await getVerificationFromTempMail(tempMailPage);
    console.log('Verification email found.');

    console.log('Step 4: Completing verification...');
    await completeVerification(windsurfPage, verification);

    console.log('Step 5: Outputting credentials...');
    await saveCredentials(email, username, password);
  } catch (error) {
    console.error(`Automation failed: ${error.message}`);
    console.error(error.stack);
  } finally {
    if (browser) {
      await delay(1500, 2500);
      await browser.close();
    }
  }
})();
