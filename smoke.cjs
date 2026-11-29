/* Browser smoke test.
 *   python3 -m http.server 8080      (in the project root, in another terminal)
 *   npm install && npx playwright install chromium
 *   npm test
 * Set BASE_URL to test another address and SHOT_DIR to save screenshots.
 */
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:8080';
const SHOTS = process.env.SHOT_DIR || '';
const errors = [];
let failed = 0;

function check(cond, msg) {
  if (cond) console.log('  ok   ' + msg);
  else { failed++; console.log('  FAIL ' + msg); }
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    // blocked Google Fonts requests (offline / sandboxed runs) are not app errors
    if (m.type() === 'error' && !/net::ERR_/.test(m.text())) errors.push('console: ' + m.text());
  });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: SHOTS + '/' + name + '.png' }); };

  console.log('Start');
  await page.goto(BASE + '/');
  await page.waitForSelector('text=শুরু করুন');
  check(!page.url().includes('page='), 'site opens the app directly');

  console.log('App');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('text=শুরু করুন');
  await page.waitForSelector('[role="dialog"]');
  const remTxt = await page.locator('[role="dialog"]').innerText();
  check(/আজ .*·/.test(remTxt) && /লাগবে/.test(remTxt) && /(কেজি|গ্রাম|টি|লিটার|মিলি|প্যাকেট|আঁটি)/.test(remTxt), 'entering the app shows today\'s meal reminder with ingredients and quantities');
  check(await page.locator('[role="dialog"] svg').count() >= 2, 'reminder shows the dish plate');
  await shot('0-reminder');
  await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
  await page.waitForSelector('nav[aria-label="মূল মেনু"]');
  const tabs = await page.locator('nav[aria-label="মূল মেনু"] button > span:first-child').allTextContents();
  const recipes = async () => {
    await page.click('nav >> text=প্ল্যান');
    if (await page.locator('h2:has-text("তিন বেলা")').count() > 0) await page.click('button:has-text("← সাপ্তাহিক চার্ট")');
    const heads = page.locator('button[aria-controls^="recSec_"]');
    const n = await heads.count();
    for (let i = 0; i < n; i++) if ((await heads.nth(i).getAttribute('aria-expanded')) !== 'true') await heads.nth(i).click();
  };
  check(tabs.join(',') === 'ফ্যামিলি,বাজেট,প্ল্যান', 'tab order: ' + tabs.join(' | '));
  check((await page.locator('nav[aria-label="মূল মেনু"] button').first().innerText()).includes('৪ জন'), 'Family tab shows member count');
  await shot('1-family');

  check(await page.locator('#memberName').count() === 0, 'member edit panel is hidden until a member is tapped');
  await page.locator('button[aria-pressed]:has-text("বাবা")').first().click();
  await page.waitForSelector('#memberName');
  check(await page.locator('#memPanel').count() === 1, 'tapping a member opens its edit panel');
  const nameInput = page.locator('#memberName');
  await nameInput.fill('আব্বু');
  check(await nameInput.inputValue() === 'আব্বু', 'typing in the name field keeps focus and value');
  await page.click('text=+ নতুন সদস্য');
  check((await page.locator('nav button').first().innerText()).includes('৫ জন'), 'adding a member updates the tab count to ৫');

  // family photo + popup
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');
  await page.locator('button[aria-label="আব্বু-এর ছবি যোগ করুন"]').click();
  await page.waitForSelector('[role="dialog"]');
  await page.locator('[role="dialog"] input[type=file]').nth(1).setInputFiles({ name: 'baba.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('[role="dialog"] img');
  const info = await page.locator('[role="dialog"]').innerText();
  check(/আব্বু/.test(info) && /বয়স ৪২/.test(info) && /ওজন ৭৫ কেজি/.test(info) && /ক্যালোরি \/ দিন/.test(info), 'member popup shows photo with name, age, kg, kcal');
  await shot('1b-member-popup');
  await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
  check(await page.locator('button[aria-label="আব্বু-এর ছবি দেখুন"] img').count() === 1, 'member card shows the uploaded photo');

  await page.click('nav >> text=বাজেট');
  check(await page.locator('#budgetInput').count() === 1, 'budget page is monthly');
  check(await page.locator('text=৳১৮,০০০').count() > 0, 'default monthly budget ৳১৮,০০০');
  await page.click('button[aria-label="মাসিক বাজেট বাড়ান"]');
  check(await page.locator('text=৳১৮,৫০০').count() > 0, 'budget + button adds ৳৫০০');
  await shot('2-budget');

  check(await page.locator('h2:has-text("মাসে কী কিনবেন")').count() === 1 && await page.locator('text=বাজেটে বাকি থাকছে').count() + await page.locator('text=বাজেটের বেশি').count() > 0, 'budget tab lists what can be bought within the monthly budget');
  // price editor changes totals
  const monthText = async () => (await page.locator('span:has-text("/ ৳১৮,৫০০")').first().innerText()).split('/')[0].trim();
  const before = await monthText();
  await page.click('text=সবজি, মাছ, মাংসের দাম দেখুন ও এডিট করুন');
  await page.fill('#price_goru', '1600');
  await page.fill('#price_rui', '700');
  await page.fill('#price_murgi', '400');
  const afterP = await monthText();
  check(before !== afterP, 'editing prices changes the monthly total (' + before + ' → ' + afterP + ')');
  await page.click('text=ডিফল্ট দাম ফিরিয়ে আনুন');
  check(await monthText() === before, 'reset prices restores the total');
  await page.click('text=সবজি, মাছ, মাংসের দাম দেখুন ও এডিট করুন');
  // low budget: local market follows the budget
  for (let i = 0; i < 33; i++) await page.click('button[aria-label="মাসিক বাজেট কমান"]');
  check(await page.locator('#budgetInput').count() === 1 && await page.locator('text=৳২,০০০').count() > 0, 'budget can go down to ৳২,০০০');
  await page.click('button[aria-controls="storeBody"]');
  const localTotal = await page.locator('button[aria-pressed]:has-text("লোকাল বাজার")').innerText();
  const lt = Number(localTotal.replace(/[^০-৯]/g, '').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)));
  check(lt >= 1800 && lt <= 2400, 'local market total follows the ৳২,০০০ budget: ' + localTotal.replace(/\n/g, ' '));
  await page.click('button[aria-controls="storeBody"]');
  await shot('2b-budget-low');
  for (let i = 0; i < 33; i++) await page.click('button[aria-label="মাসিক বাজেট বাড়ান"]');

  // grocery tab is gone; its weekly summary card now sits under the budget
  check(await page.locator('nav >> text=লিস্ট').count() === 0, 'no grocery tab any more');
  await page.click('nav >> text=বাজেট');
  check(await page.locator('text=এই সপ্তাহের বাজার').count() === 1, 'weekly shopping summary is shown under the budget');
  check(await page.locator('text=Monthly budget').count() === 0 && await page.locator('text=Compare stores').count() === 0 && await page.locator('text=সপ্তাহে গড়ে').count() === 0, 'budget tab has no extra explanatory sentences');
  check(await page.locator('text=মাসের হিসাব').count() === 0 && await page.locator('text=নিজের আইটেম যোগ করুন').count() === 0, 'grocery list parts are removed');
  await shot('3-budget-bottom');


  await recipes();
  check(await page.locator('h2:has-text("রেসিপি")').count() === 1, 'recipes live inside the plan tab');
  await page.click('text=+ নিজের রেসিপি তৈরি করুন');
  await page.fill('#recName', 'শুটকি ভর্তা');
  await page.click('button[aria-pressed]:has-text("রাত")');
  await page.fill('#recIng', 'শুটকি, পেঁয়াজ, মরিচ');
  await shot('4-recipe-form');
  await page.click('text=রেসিপি সেভ করুন');
  check(await page.locator('h2:has-text("আমার রেসিপি")').count() === 1, 'own recipe created');
  await page.click('button:has-text("এডিট")');
  check(await page.locator('#recName').inputValue() === 'শুটকি ভর্তা', 'edit opens the form with the recipe');
  await page.click('button:has-text("বাতিল")');

  await page.click('nav >> text=প্ল্যান');
  check(await page.locator('button:has-text("ক্যালেন্ডার")').count() === 1, 'weekly toggle shown');
  check(!/৳/.test((await page.locator('body').innerText()).split('রেসিপি')[0].replace(/আজকের খরচ\s*৳[০-৯,]+/, '')), 'plan shows taka only as today cost, nowhere else above recipes');
  {
    const ys = async (t) => (await page.locator('text=' + t).first().boundingBox()).y;
    check(await ys('ক্যালেন্ডার') < await ys('আজকের খরচ') && await ys('আজকের খরচ') < await ys('আজকের খাবার'), 'plan order: weekly chart, today calories+cost, today meals');
  }
  await shot('5-plan-week');
  check(await page.locator('button[aria-label^="শনিবার"][aria-label*=":"]').count() === 1, 'weekly chart is compact: day chips only until opened');
  await page.click('button:has-text("ক্যালেন্ডার")');
  const cell = page.locator('button[aria-label^="সোমবার, ১৬ নভেম্বর"]');
  check(await cell.count() === 1, 'calendar shows dated cells with weekday names');
  await cell.click();
  check(/৳/.test('') === false && await page.locator('text=বাছাই করা সপ্তাহ').count() > 0, 'calendar selects the week of the tapped date');
  await shot('5b-calendar');
  await page.click('button:has-text("চার্ট দেখুন")');
  await page.locator('button[aria-label^="শনিবার"][aria-label*=":"]').click();
  check(await page.locator('h2:has-text("তিন বেলা")').count() === 1, 'day view with three meals');
  await shot('6-plan-day');

  const slots = ['নাস্তা', 'দুপুর', 'রাত'];
  for (let i = 0; i < 3; i++) {
    await page.locator('button[aria-label^="' + slots[i] + ':"]').click();
    await page.waitForSelector('[role="dialog"]');
    const svgs = await page.locator('[role="dialog"] svg').count();
    check(svgs >= 2, slots[i] + ' popup draws ' + svgs + ' dish illustrations');
    if (i === 0) {
      await page.locator('[role="dialog"] input[type=file]').nth(1).setInputFiles({ name: 'dish.png', mimeType: 'image/png', buffer: PNG });
      await page.waitForSelector('[role="dialog"] img[alt$="আপনার তোলা ছবি"]');
      check(true, 'dish popup accepts an uploaded photo');
    }
    await shot('7-popup-' + (i + 1));
    await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
    check(await page.locator('[role="dialog"]').count() === 0, slots[i] + ' popup closes');
  }

  console.log('Recipe popup → plan');
  await recipes();
  await page.click('button[aria-label^="মুড়ি"]');
  await page.waitForSelector('[role="dialog"]');
  check(await page.locator('[role="dialog"] svg').count() >= 1, 'recipe popup draws the plate for মুড়ি/দুধ type dishes');
  check(await page.locator('[role="dialog"] >> text=প্ল্যানে যোগ করুন').count() > 0, 'recipe popup offers add to plan');
  await shot('8-recipe-popup');
  await page.locator('[role="dialog"] button:has-text("রাত")').first().click();
  await page.locator('[role="dialog"] button:text-is("মঙ্গল")').click();
  await page.click('[role="dialog"] button:has-text("য় যোগ করুন")');
  check(await page.locator('h2:has-text("তিন বেলা")').count() === 1, 'after adding, plan day view opens');
  check(await page.locator('h2:has-text("মঙ্গলবার")').count() === 1, 'the chosen day (মঙ্গলবার) is shown');
  const dinner = await page.locator('button[aria-label^="রাত:"]').innerText();
  check(/মুড়ি/.test(dinner), 'dinner of that day is now the added recipe: ' + dinner.split('\n')[1]);
  await page.locator('button[aria-label^="রাত:"]').click();
  await page.waitForSelector('[role="dialog"]');
  await page.locator('[role="dialog"] input[type=file]').nth(1).setInputFiles({ name: 'dish.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('[role="dialog"] [role="img"] img');
  check(await page.locator('[role="dialog"] [role="img"] svg').count() === 0, 'photo is shown round inside the plate (drawn items hidden)');
  await shot('9-plate-photo');
  await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');

  console.log('Persistence');
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForSelector('[role="dialog"]');
  check(/আজ/.test(await page.locator('[role="dialog"]').innerText()), 'after reload: the reminder opens first');
  await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
  await page.waitForSelector('nav[aria-label="মূল মেনু"]');
  check((await page.locator('nav button').first().innerText()).includes('৫ জন'), 'after reload: app opens directly with the saved family (৫ জন)');
  check(await page.locator('button[aria-label="আব্বু-এর ছবি দেখুন"] img').count() === 1, 'after reload: member photo is still there');
  await page.click('nav >> text=বাজেট');
  check(await page.locator('text=এই সপ্তাহের বাজার').count() === 1, 'after reload: budget tab still shows the weekly summary');
  await page.click('nav >> text=প্ল্যান');
  await page.locator('button[aria-label^="মঙ্গলবার"][aria-label*=":"]').click();
  check(/মুড়ি/.test(await page.locator('button[aria-label^="রাত:"]').innerText()), 'after reload: the plan keeps the added recipe');
  await page.locator('button[aria-label^="রাত:"]').click();
  check(await page.locator('[role="dialog"] [role="img"] img').count() === 1, 'after reload: dish photo is still on the plate');
  await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');

  console.log('Cloud sync (stub)');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => {
    // in-memory fake of window.ThalaCloud, shared through sessionStorage-free closure per page
    const bus = (window.top.__thalaRemote = window.top.__thalaRemote || { doc: null });
    const L = [];
    window.ThalaCloud = {
      enabled: true, user: null,
      onAuth(f) { L.push(f); },
      signIn() { this.user = { uid: 'u1', name: 'Test User', email: 't@example.com' }; L.forEach((f) => f(this.user)); return Promise.resolve(); },
      signOut() { this.user = null; L.forEach((f) => f(null)); return Promise.resolve(); },
      pull() { return Promise.resolve(bus.doc); },
      push(r) { bus.doc = r; window.__pushed = (window.__pushed || 0) + 1; return Promise.resolve(); }
    };
  });
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/?page=App');
  await p2.click('text=শুরু করুন');
  await p2.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
  await p2.locator('button[aria-pressed]:has-text("বাবা")').first().click();
  await p2.locator('#memberName').fill('বাবা-মা-পরীক্ষা');
  await p2.click('text=Google দিয়ে লগইন করুন');
  await p2.waitForSelector('text=লগইন আছে: Test User');
  await p2.waitForFunction(() => window.__pushed >= 1);
  check(true, 'cloud: signing in pushes the saved family to the cloud');
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx3.addInitScript(() => {
    const L = [];
    window.ThalaCloud = {
      enabled: true, user: null,
      onAuth(f) { L.push(f); },
      signIn() { this.user = { uid: 'u1', name: 'Test User', email: 't@example.com' }; L.forEach((f) => f(this.user)); return Promise.resolve(); },
      signOut() { return Promise.resolve(); },
      pull() { return Promise.resolve(window.__remote || null); },
      push() { return Promise.resolve(); }
    };
  });
  const remote = await p2.evaluate(() => window.top.__thalaRemote.doc);
  await ctx3.addInitScript((r) => { window.__remote = r; }, remote);
  const p3 = await ctx3.newPage();
  await p3.goto(BASE + '/?page=App');
  await p3.click('text=শুরু করুন');
  await p3.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
  await p3.click('text=Google দিয়ে লগইন করুন');
  await p3.waitForSelector('text=ক্লাউড থেকে আপনার সেভ করা তথ্য আনা হয়েছে।');
  await p3.locator('button[aria-pressed]:has-text("বাবা-মা-পরীক্ষা")').first().click();
  check(await p3.locator('#memberName').inputValue() === 'বাবা-মা-পরীক্ষা', 'cloud: a new device gets the same family after login');
  await ctx2.close(); await ctx3.close();

  console.log('Fix pass: Esc, focus, filter, today card');
  await page.click('nav >> text=প্ল্যান');
  if (await page.locator('button:has-text("সাপ্তাহিক চার্ট")').count()) await page.click('button:has-text("সাপ্তাহিক চার্ট")');
  const todayBtn = page.locator('button[aria-label^="আজ নাস্তা:"]');
  check(await todayBtn.count() === 1, 'plan shows the "আজকের খাবার" card');
  await todayBtn.click();
  await page.waitForSelector('[role="dialog"]');
  await page.waitForTimeout(150);
  check(await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]')), 'focus moves into the dialog');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  check(await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]')), 'Tab stays inside the dialog');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check(await page.locator('[role="dialog"]').count() === 0, 'Escape closes the dialog');
  await page.click('nav >> text=প্ল্যান');
  if (await page.locator('h2:has-text("তিন বেলা")').count() > 0) await page.click('button:has-text("← সাপ্তাহিক চার্ট")');
  const secs = page.locator('button[aria-controls^="recSec_"]');
  check(await secs.count() === 3, 'recipes are three dropdowns (নাস্তা, দুপুর, রাত)');
  check(await page.locator('button[aria-label*="প্লেট ও বানানোর"]').count() === 0, 'recipe dropdowns are closed by default');
  await secs.nth(2).click();
  check(await secs.nth(2).getAttribute('aria-expanded') === 'true' && await page.locator('button[aria-label*="প্লেট ও বানানোর"]').count() > 0, 'tapping রাত opens only its recipes');
  await secs.nth(2).click();
  // saving a recipe puts it into today's matching meal
  await secs.nth(0).click();
  const bRows = page.locator('button[aria-label^="আজকের নাস্তা হিসেবে সেভ করুন:"]');
  const nB = await bRows.count();
  check(nB > 0, 'breakfast recipes offer a save-to-today button');
  const pick = bRows.nth(nB - 1);
  const pickLabel = (await pick.getAttribute('aria-label')).replace('আজকের নাস্তা হিসেবে সেভ করুন: ', '');
  await pick.click();
  check(await page.locator('[role=status]:has-text("আজকের নাস্তা বদলে হলো")').count() === 1, 'saving shows a confirmation');
  const todayBox = page.locator('div:has(> h2:has-text("আজকের খাবার"))').first();
  check((await todayBox.innerText()).includes(pickLabel), "saved breakfast now appears in today's meals: " + pickLabel);
  check(await page.locator('button[aria-label^="আজকের নাস্তা হিসেবে সেভ করা আছে:"]').count() === 1, 'saved recipe is marked as saved for today');
  await secs.nth(0).click();
  await page.click('nav >> text=ফ্যামিলি');

  console.log('Project hub');
  await page.click('nav >> text=ফ্যামিলি');
  check(await page.locator('.hub-row [role="listitem"]').count() === 5, 'hub shows exactly 5 cards when the page opens');
  await page.click('button[aria-controls="hubBody"]');
  check(await page.locator('.hub-row').count() === 0, 'hub arrow collapses the cards');
  await page.click('button[aria-controls="hubBody"]');
  await page.click('button[aria-label="নির্বাচিত কার্ড এডিট করুন"]');
  await page.waitForSelector('#hubDlg');
  await page.fill('#hubName', 'KIDS LEARNING 2');
  await page.click('button:has-text("সেভ করুন")');
  check(await page.locator('text=KIDS LEARNING 2').count() > 0, 'hub card can be edited');
  await page.click('button[aria-label="নির্বাচিত কার্ড এডিট করুন"]');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  check(await page.locator('#hubDlg').count() === 0, 'Esc closes the hub editor');

  console.log('Editable budget sections');
  await page.click('nav >> text=বাজেট');
  check(await page.locator('#storeBody').count() === 0, 'store box starts closed');
  await page.click('button[aria-controls="storeBody"]');
  check(await page.locator('#storeBody').count() === 1, 'store box opens as a dropdown');
  await page.click('button[aria-controls="storeBody"]');
  const secTabs = page.locator('div[aria-label="সেকশন বেছে নিন"] button');
  check(await secTabs.count() >= 4, 'section tabs sit in one row: ' + await secTabs.count());
  await secTabs.filter({ hasText: 'মাংস ও মাছ' }).click();
  check(await page.locator('#cap_meat').count() === 1, 'meat tab shows its own budget field');
  await page.locator('#cap_meat').fill('2000');
  check(/৳২,০|৳১,৯/.test(await secTabs.filter({ hasText: 'মাংস ও মাছ' }).innerText()), 'section budget rescales the section total');
  const q0 = await page.locator('input[id^="q_"]').first().inputValue();
  await page.locator('input[id^="t_"]').first().fill('500');
  const q1 = await page.locator('input[id^="q_"]').first().inputValue();
  check(q0 !== q1, 'editing the amount changes the quantity: ' + q0 + ' -> ' + q1);
  await page.click('button:has-text("+ নিজের")');
  await page.fill('#ownName', 'ইলিশ');
  await page.fill('#ownPrice', '1500');
  await page.click('button:has-text("যোগ করুন")');
  check(await page.locator('text=ইলিশ').count() > 0, 'own product can be added in a section');
  await page.click('button[aria-label="ইলিশ মুছে ফেলুন"]');
  check(await page.locator('text=ইলিশ').count() === 0, 'own product can be removed');
  await page.locator('#budgetInput').fill('30000');
  check((await page.locator('#budgetInput').inputValue()) === '30000', 'monthly budget can be typed');
  await page.click('button:has-text("সেভ করুন")');
  check(await page.locator('[role="status"]:has-text("সেভ হয়েছে")').count() === 1, 'budget save shows a confirmation');
  check(await page.locator('#buyLog').count() === 1, 'saved list opens after saving');
  check(await page.locator('#buyLog button[aria-expanded="true"]').count() === 1, 'saved month is expanded with its items');
  check(await page.locator('#buyLog >> text=আলু').count() >= 1, 'saved list shows the item names');
  const gm = await page.locator('#buyLog a:has-text("Gmail")').first().getAttribute('href');
  check(/^https:\/\/mail\.google\.com\/mail\/\?view=cm/.test(gm) && gm.includes('body=') && gm.length < 7500, 'Gmail link is a valid compose link');
  await page.locator('#buyLog button:has-text("PDF")').first().click();
  await page.waitForSelector('iframe[srcdoc]', { state: 'attached' });
  const pdfHtml = await page.locator('iframe[srcdoc]').first().getAttribute('srcdoc');
  check(pdfHtml.includes('আলু') && pdfHtml.includes('মোট') && !/<script/i.test(pdfHtml), 'PDF page holds the saved items and total, no scripts');
  await page.click('button[aria-label="পরের মাস"]');
  await page.click('button:has-text("সেভ করুন")');
  check(await page.locator('#buyLog button[aria-expanded]').count() === 2, 'a second month is saved separately');
  await page.reload();
  await page.waitForSelector('[role="dialog"]');
  await page.click('button[aria-label="পপ-আপ বন্ধ করুন"]');
  await page.click('nav >> text=বাজেট');
  await page.click('button:has-text("সেভ করা তালিকা")');
  check(await page.locator('#buyLog button[aria-expanded]').count() === 2, 'saved months survive a reload');
  await page.click('nav >> text=প্ল্যান');

  console.log('Built-in dish photos');
  await recipes();
  const nRec = await page.locator('button[aria-label*="প্লেট ও বানানোর"]').count();
  check(nRec >= 70, 'recipe list has the new dishes: ' + nRec);
  check(await page.locator('img.thumb').count() >= 50, 'recipe rows show round thumbnails');
  await page.locator('button[aria-label^="কাচ্চি বিরিয়ানি"]').first().click();
  await page.waitForSelector('[role="dialog"] img.dish-img');
  check(await page.evaluate(() => { const i = document.querySelector('[role="dialog"] img.dish-img'); return i.complete && i.naturalWidth > 100; }), 'built-in dish photo loads in the plate popup');
  check(await page.locator('[role="dialog"] >> text=ছবি সরান').count() === 0, 'no remove button for built-in photos');
  await page.keyboard.press('Escape');

  check(errors.length === 0, 'no console or page errors' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
  if (failed) { console.log('\n' + failed + ' check(s) failed'); process.exit(1); }
  console.log('\nAll checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
