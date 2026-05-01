const { chromium } = require('playwright');
const fs = require('fs/promises');

const delay = (min = 1000, max = 3000) =>
  new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (max - min + 1)) + min));

function randomFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function generateFirstName() {
  const names = ['Arif', 'Nabil', 'Sami', 'Raihan', 'Tanvir', 'Imran', 'Hasan', 'Nayeem'];
  return randomFrom(names);
}

function generateLastName() {
  const names = ['Rahman', 'Khan', 'Ahmed', 'Hossain', 'Islam', 'Sarker', 'Chowdhury', 'Kabir'];
  return randomFrom(names);
}

function generateUsername(firstName, lastName) {
  return `${firstName.toLowerCase()}${lastName.toLowerCase()}${Math.floor(100000 + Math.random() * 900000)}`;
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

async function fillWindsurfRegisterForm(page, email, firstName, lastName) {
  await page.goto('https://windsurf.com/account/register', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle');
  await delay();

  const firstNameField = page
    .locator('input[name*="first" i], input[placeholder*="first" i], input[aria-label*="first" i]')
    .first();
  const lastNameField = page
    .locator('input[name*="last" i], input[placeholder*="last" i], input[aria-label*="last" i]')
    .first();
  const emailField = page
    .locator('input[type="email"], input[name*="email" i], input[placeholder*="email" i]')
    .first();

  await firstNameField.waitFor({ timeout: 30000 });
  await firstNameField.fill(firstName);
  await delay();

  await lastNameField.waitFor({ timeout: 30000 });
  await lastNameField.fill(lastName);
  await delay();

  await emailField.waitFor({ timeout: 30000 });
  await emailField.fill(email);
  await delay();

  const termsCheckbox = page.locator('input[type="checkbox"]').first();
  if (await termsCheckbox.count()) {
    await termsCheckbox.check({ force: true });
    await delay();
  }

  const continueButton = page
    .locator('button:has-text("Continue"), button[type="submit"], button:has-text("Create")')
    .first();
  if (await continueButton.count()) {
    await continueButton.click();
  }
}

async function saveCredentials(email, username, password, firstName, lastName) {
  const content = `## Windsurf Account Created ✅\n- **Email:** ${email}\n- **Password:** ${password}\n- **Username:** ${username}\n- **First name:** ${firstName}\n- **Last name:** ${lastName}\n`;
  await fs.writeFile('windsurf_account.md', content, 'utf8');
  console.log('\n```md');
  console.log(content.trim());
  console.log('```\n');
}

(async () => {
  let browser;
  try {
    const firstName = generateFirstName();
    const lastName = generateLastName();
    const username = generateUsername(firstName, lastName);
    const password = generatePassword(14);

    browser = await chromium.launch({ headless: false, slowMo: 100 });
    const context = await browser.newContext();

    const tempMailPage = await context.newPage();
    console.log('Step 1: Getting temp email...');
    const email = await getTempEmail(tempMailPage);
    console.log(`Temp email acquired: ${email}`);

    console.log('Step 2: Opening Windsurf register and filling first name, last name, email...');
    const windsurfPage = await context.newPage();
    await fillWindsurfRegisterForm(windsurfPage, email, firstName, lastName);

    console.log('Step 3: Outputting credentials...');
    await saveCredentials(email, username, password, firstName, lastName);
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
