import { test, expect } from '@playwright/test';

const missions = [
  { id: 'study', title: 'Revisão de matemática', description: 'Revise um capítulo.', type: 'estudo', experienceReward: 25, coinReward: 15, actionable: true, cadence: 'DAILY' },
  { id: 'training', title: 'Treino de força', description: 'Complete seu treino.', type: 'treino', experienceReward: 30, coinReward: 20, actionable: true, cadence: 'DAILY' },
];

test('AI replies render readable Markdown and reject executable HTML', async ({ page }) => {
  const errors = await setup(page);
  await page.route('**/api/ai/chat', (route) => route.fulfill({ json: {
    reply: '**Calendário de hoje**\n\n| Atividade | Status |\n| --- | --- |\n| Estudar matemática | Pendente |\n\n- Reserve 25 minutos.\n- Faça uma pausa.\n\nPrimeira linha\nSegunda linha\n\n<img src=x onerror="window.chatInjected=true"><script>window.chatInjected=true</script>[link](javascript:alert(1))',
  } }));
  await page.locator('#app-sidebar .sidebar-link[data-view=ai]').click();
  await page.locator('#ai-external-consent').check();
  await page.locator('#ai-chat-input').fill('O que tenho no calendário hoje?');
  await page.locator('#ai-chat-form button[type=submit]').click();
  const reply = page.locator('.chat-bubble--assistant').last();
  await expect(reply.locator('strong')).toHaveText('Calendário de hoje');
  await expect(reply.locator('table tbody tr')).toHaveCount(1);
  await expect(reply.locator('li')).toHaveCount(2);
  await expect(reply.locator('br')).toHaveCount(1);
  await expect(reply.locator('img, script, [onerror], a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.chatInjected)).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('.main-content').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await reply.screenshot({ path: 'test-results/ai-markdown.png', animations: 'disabled' });
  expect(errors).toEqual([]);
});

test('long AI plans and account controls fit narrow mobile screens', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const errors = await setup(page);
  await page.route('**/api/ai/chat', (route) => route.fulfill({ json: {
    reply: 'Rotina de hoje\n\n| Horário | Atividade | Duração | Observações |\n| --- | --- | --- | --- |\n| 06:30–07:00 | Café da manhã e planejamento | 30 minutos | Organize os compromissos do dia com tranquilidade. |',
  } }));
  await page.locator('#btn-command').click();
  await page.locator('#command-search').fill('Assistente');
  await page.locator('.command-result').first().click();
  await page.locator('#ai-external-consent').check();
  await page.locator('#ai-chat-input').fill('Organize minha rotina');
  await page.locator('#ai-chat-form button[type=submit]').click();
  const reply = page.locator('.chat-bubble--assistant').last();
  await expect(reply.locator('tbody td')).toHaveCount(4);
  await expect(reply.locator('tbody td').first()).toHaveAttribute('data-label', 'Horário');
  expect(await page.locator('#view-ai').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const dimensions = await page.locator('.user-avatar--topbar').evaluate((el) => ({width: el.clientWidth, height: el.clientHeight}));
  expect(Math.abs(dimensions.width - dimensions.height)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('cosmetic store purchases, equips and applies profile themes', async ({ page }) => {
  const errors = await setup(page);
  let state = {
    coins: 300,
    items: [{
      id: 'theme-aurora',
      category: 'THEME',
      rarity: 'RARE',
      name: 'Aurora Theme',
      description: 'Paleta fria inspirada nas luzes do norte.',
      cost: 120,
      featured: true,
      owned: false,
      equipped: false,
      slot: 'THEME'
    }]
  };
  await page.route('**/api/cosmetics**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/purchase')) {
      state = { coins: 180, items: [{ ...state.items[0], owned: true }] };
    } else if (path.endsWith('/equipped') && route.request().method() === 'PUT') {
      state = { coins: state.coins, items: [{ ...state.items[0], owned: true, equipped: true }] };
    }
    await route.fulfill({ json: state });
  });

  await page.locator('#app-sidebar .sidebar-link[data-view=shop]').click();
  await page.locator('[data-store-mode=cosmetics]').click();
  await expect(page.locator('#cosmetic-grid .store-cosmetic-card')).toHaveCount(1);
  await page.locator('#cosmetic-grid .store-cosmetic-card button.btn-complete').click();
  await expect(page.locator('#cosmetic-grid .store-cosmetic-card button.btn-complete')).toHaveText('Equipar');
  await page.locator('#cosmetic-grid .store-cosmetic-card button.btn-complete').click();
  await expect(page.locator('body')).toHaveClass(/cosmetic-theme-aurora/);
  expect(errors).toEqual([]);
});

test('gold appearance preset applies, persists and keeps ASCEND glass panels', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('#btn-customize').click();
  await page.locator('[data-theme-preset="gold"]').click();

  await expect(page.locator('#customization-preview-theme')).toHaveText('Gold');
  await expect(page.locator('body')).toHaveAttribute('data-custom-skin', 'gold');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())).toBe('#e6b84c');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ascend.customization.v1')).preset)).toBe('gold');

  const glass = await page.locator('#app-shell .feature-panel').first().evaluate((element) => {
    const style = getComputedStyle(element);
    return { blur: style.backdropFilter, background: style.backgroundImage };
  });
  expect(glass.blur).toContain('blur(');
  expect(glass.background).toContain('linear-gradient');

  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-custom-skin', 'gold');
  await expect(page.locator('#customization-preview-theme')).toHaveText('Gold');
  expect(errors).toEqual([]);
});

test('appearance presets and zero glow persist without losing the light theme', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('#btn-customize').click();
  for (const preset of ['crimson', 'lime', 'purple', 'blue', 'gold']) {
    await page.locator(`[data-theme-preset="${preset}"]`).click();
    await expect(page.locator('body')).toHaveAttribute('data-custom-skin', preset);
    await expect(page.locator(`[data-theme-preset="${preset}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await page.locator('[data-theme-preset="purple"]').click();
  await page.locator('#customization-glow').fill('0');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ascend.customization.v1')).glow)).toBe(0);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-custom-skin', 'purple');
  await expect(page.locator('#customization-glow')).toHaveValue('0');
  await page.locator('#btn-theme-toggle').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  const lightPalette = await page.evaluate(() => ({
    accent: getComputedStyle(document.querySelector('#app-shell')).getPropertyValue('--accent').trim(),
    buttonBackground: getComputedStyle(document.querySelector('#view-status .hero-actions .auth-submit')).backgroundImage,
    characterOpacity: getComputedStyle(document.querySelector('#view-status .hero-characters')).opacity
  }));
  expect(lightPalette.accent).toBe('#b900ff');
  expect(lightPalette.buttonBackground).toContain('185');
  expect(lightPalette.characterOpacity).toBe('1');
  expect(errors).toEqual([]);
});

async function navigateOnMobile(page, view) {
  const mobileLink = page.locator(`.mobile-tabbar .mobile-nav-link[data-view=${view}]`);
  if (await mobileLink.count()) {
    await mobileLink.click();
    return;
  }

  const commandLabels = {
    vault: 'Cofre',
    shop: 'Loja',
    ai: 'Assistente IA',
    inventory: 'Inventario',
    achievements: 'Conquistas',
    ranking: 'Ranking',
  };
  await page.locator('#btn-command').click();
  await page.locator('#command-search').fill(commandLabels[view] || view);
  await page.locator('.command-result').first().click();
}

test('Genesis previews original artwork, filters ownership and equips one frame across views', async ({page})=>{
  const errors=await setup(page);
  let coins=500;
  const items=['RARE','EPIC','LEGENDARY'].map((rarity,index)=>{
    const id='genesis-frame-0'+(index+1),root='/cosmetics/genesis/';
    return {id,category:'PROFILE_FRAME',slot:'AVATAR_FRAME',collection:'GENESIS',name:['Genesis Core','Genesis Circuit Crown','Genesis Quantum Halo'][index],rarity,cost:[500,1000,1800][index],description:'Moldura Genesis',owned:false,equipped:false,staticAsset:root+'frames/'+id+'-static.png',animatedAsset:root+'frames/'+id+'-animated.webp',previewUrl:root+'thumbnails/'+id+'.webp'};
  });
  await page.route('**/api/cosmetics**',async route=>{
    const path=new URL(route.request().url()).pathname, method=route.request().method();
    if(path.endsWith('capabilities'))return route.fulfill({json:{admin:false}});
    if(path.endsWith('purchase')){items[0].owned=true;coins=0;}
    if(path.endsWith('/equipped') && method==='PUT')items[0].equipped=true;
    if(method==='DELETE')items[0].equipped=false;
    await route.fulfill({json:{items,coins}});
  });
  await page.locator('#app-sidebar [data-view=market]').click();
  const market=page.locator('#view-market'), cards=market.locator('.genesis-card');
  await expect(cards).toHaveCount(3);
  await market.getByRole('button',{name:'Lendários'}).click();
  await expect(cards).toHaveCount(1);await expect(cards).toContainText('Quantum');
  await market.getByRole('button',{name:'Todos',exact:true}).click();
  await cards.first().getByText('Visualizar').click();
  const dialog=page.getByRole('dialog');
  const overlay=dialog.locator('picture img');
  await expect.poll(()=>overlay.evaluate(img=>img.complete && img.currentSrc.endsWith('-animated.webp'))).toBe(true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(()=>overlay.evaluate(img=>img.complete && img.currentSrc.endsWith('-static.png'))).toBe(true);
  await dialog.getByRole('button',{name:'Comprar'}).click();
  await market.getByRole('button',{name:'Meu inventário'}).click();
  const studio=page.locator('#view-studio'),stage=studio.locator('.genesis-stage');
  await studio.getByRole('button',{name:'Experimentar'}).last().click();
  await expect(stage).toContainText('Quantum');
  await expect(page.locator('.user-avatar--topbar picture')).toHaveCount(0);
  await studio.getByRole('button',{name:'Experimentar'}).first().click();
  await stage.getByRole('button',{name:'Equipar',exact:true}).click();
  await expect(page.locator('.user-avatar--topbar picture img')).toHaveAttribute('src',items[0].staticAsset);
  await stage.getByRole('button',{name:'Desequipar'}).click();
  await expect(page.locator('.user-avatar--topbar picture')).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  expect(await studio.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

async function setup(page, authenticated = true, onboardingCompleted = true, initialCoins = 300) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://accounts.google.com/gsi/client', (route) => route.abort());
  if (authenticated) await page.addInitScript(() => localStorage.setItem('ascend.auth.token.2026-04-27-reset-1', 'test-token'));
  let user = { id: 1, name: 'Hunter Teste', email: 'hunter@example.com', avatar: null, onboardingCompleted };
  let profilePosts = [];
  let publicFollowing = true;
  let publicFriendStatus = 'INCOMING';
  const profile = {
    id: 1, name: 'Hunter Teste', username: 'hunter', avatar: 'male',
    bio: 'Uma jornada por dia.', tags: ['consistência'], visibility: 'PUBLIC',
    joinedAt: '2026-01-01T12:00:00Z', level: 3, rank: 'E', xp: 250,
    nextLevelXp: 500, streakDays: 4, followers: 12, following: 8
  };
  let completed = ['training'];
  const status = () => ({ name: 'Hunter Teste', handle: '@hunter', level: 3, rank: 'E', experience: 250, nextLevelExperience: 500, streakDays: 4, coins: initialCoins, stats: [], dailyMissions: missions, completedMissionIds: completed });
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data;
    if (path.endsWith('/health')) data = { status: 'UP', application: 'ascend-api' };
    else if (path.endsWith('/auth/me')) data = user;
    else if (path.endsWith('/auth/avatar')) {
      user = { ...user, avatar: route.request().postDataJSON().avatar, onboardingCompleted: true };
      profile.avatar = user.avatar;
      data = user;
    }
    else if (path.endsWith('/auth/login') || path.endsWith('/auth/register')) data = { token: 'test-token', user };
    else if (path.endsWith('/profile/follow/2')) {
      publicFollowing = route.request().method() === 'POST';
      data = {};
    }
    else if (path.endsWith('/profile/friends/2')) {
      if (route.request().method() === 'PUT') publicFriendStatus = 'ACCEPTED';
      else if (route.request().method() === 'DELETE') publicFriendStatus = 'NONE';
      else publicFriendStatus = 'OUTGOING';
      data = { status: publicFriendStatus };
    }
    else if (path.endsWith('/profile/players/2')) {
      const { xp, nextLevelXp, streakDays, ...publicProfile } = profile;
      data = {
        ...publicProfile,
        id: 2,
        name: 'Aliada ASCEND',
        username: 'aliada',
        followingCount: 3,
        following: publicFollowing,
        friendStatus: publicFriendStatus,
        posts: []
      };
    }
    else if (path.endsWith('/profile/posts') && route.request().method() === 'POST') {
      profilePosts.unshift({
        id: profilePosts.length + 1,
        content: route.request().postDataJSON().content,
        createdAt: new Date().toISOString(),
        likes: 0,
        comments: 0,
        liked: false
      });
      data = profilePosts[0];
    }
    else if (path.endsWith('/profile') && route.request().method() === 'PUT') {
      const updates = route.request().postDataJSON();
      profile.bio = updates.bio;
      profile.tags = updates.tags;
      profile.visibility = updates.visibility;
      if (Object.hasOwn(updates, 'profileImage')) profile.profileImage = updates.profileImage || null;
      data = { ...profile, posts: profilePosts };
    }
    else if (path.endsWith('/profile') && route.request().method() === 'GET') data = { ...profile, posts: profilePosts };
    else if (path.endsWith('/profile/friends')) data = [{ id: 2, name: 'Aliada ASCEND', username: 'aliada', avatar: 'female' }];
    else if (path.endsWith('/complete')) { completed = ['training', 'study']; data = status(); }
    else if (path.endsWith('/player/status')) data = status();
    else if (path.endsWith('/planner')) data = { headline: 'Seu plano de evolução', summary: 'Um passo por dia.', insights: [], dailyMissions: missions, weeklyMissions: [], monthlyMissions: [], completedMissionIds: completed };
    else if (path.endsWith('/shop')) data = { coins: initialCoins, purchases: [], offers: [] };
    else if (path.endsWith('/ranking')) data = { players: [] };
    else if (path.endsWith('/ai/chat')) data = { reply: 'Comece com uma missão de estudo.', provider: 'local' };
    else data = {};
    await route.fulfill({ json: data });
  });
  await page.goto('/');
  await expect(page.locator(authenticated ? '#app-shell' : '#auth-screen')).toBeVisible();
  return errors;
}

test('launch layout keeps navigation, balance and notifications usable', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await setup(page);
  const sidebar = page.locator('#app-sidebar');
  await page.evaluate(() => window.scrollTo(0, 500));
  const before = await sidebar.boundingBox();
  await page.evaluate(() => window.scrollTo(0, 1000));
  const after = await sidebar.boundingBox();
  expect(Math.abs(before.y - after.y)).toBeLessThan(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('#coins-val-mobile')).toBeVisible();
  await expect(page.locator('#coins-val-mobile')).toHaveText('300');
  await page.locator('.ascend-topbar').screenshot({ path: 'test-results/launch-mobile-header.png', animations: 'disabled' });
  await page.locator('#coins-badge').click();
  await expect(page.locator('#vault-title')).toHaveText('Cofre');
  await page.locator('#btn-toggle-popup').click();
  const popup = await page.locator('#system-popup').boundingBox();
  expect(popup.height).toBeLessThan(300);
  await page.locator('#popup-close').click();
  await page.locator('.mobile-nav-link[data-view=studies]').click();
  await expect(page.locator('#pomodoro-guide-title')).toBeVisible();
  await page.locator('#btn-theme-toggle').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.mobile-nav-link.active')).toBeVisible();
  await page.locator('.mobile-nav-link[data-view=status]').click();
  await page.screenshot({ path: 'test-results/launch-mobile-light.png', animations: 'disabled' });
  expect(errors).toEqual([]);
});

test('large mobile balance fits its button and remains exact in the vault', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const errors = await setup(page, true, true, 10090940);
  const badge = page.locator('#coins-badge');
  await expect(badge).toHaveAttribute('aria-label', 'Abrir Cofre. Moedas atuais: 10.090.940');
  await expect(page.locator('#coins-val-mobile')).toHaveText('10,1 mi');
  expect(await badge.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await badge.click();
  await expect(page.locator('#vault-balance')).toHaveText('10.090.940');
  expect(errors).toEqual([]);
});

test('mobile attribute cards fill their columns and labels remain readable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const errors = await setup(page);
  const cards = page.locator('.player-attributes > [role=listitem]');
  await expect(cards).toHaveCount(5);
  const layout = await cards.evaluateAll((items) => items.map((item) => {
    const card = item.querySelector('.mini-card');
    const label = item.querySelector('.mini-card-label');
    return { itemWidth: item.getBoundingClientRect().width, cardWidth: card.getBoundingClientRect().width, labelFits: label.scrollWidth <= label.clientWidth + 1, labelHeight: label.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(label).lineHeight) };
  }));
  for (const item of layout) {
    expect(item.cardWidth).toBeGreaterThan(item.itemWidth * .85);
    expect(item.labelFits).toBe(true);
    expect(item.labelHeight).toBeLessThan(item.lineHeight * 1.5);
  }
  expect(errors).toEqual([]);
});

test('login tabs and security status have room for their text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, false);
  for (const selector of ['#tab-login', '.auth-status']) {
    const fits = await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits).toBe(true);
  }
});

test('calendar legend distinguishes mission, training and focus', async ({ page }) => {
  await setup(page);
  await page.locator('#app-sidebar [data-view=calendar]').click();
  const colors = await page.locator('.calendar-legend .calendar-day-dot').evaluateAll((dots) => dots.map((dot) => getComputedStyle(dot).backgroundColor));
  expect(new Set(colors).size).toBe(3);
});

test('authentication, password visibility and login', async ({ page }) => {
  const errors = await setup(page, false);
  await page.locator('#login-email').fill('hunter@example.com');
  await page.locator('#login-password').fill('test-password');
  await page.getByRole('button', { name: 'Mostrar senha' }).first().click();
  await expect(page.locator('#login-password')).toHaveAttribute('type', 'text');
  await page.locator('#login-form button[type=submit]').click();
  await expect(page.locator('.evolution-hero')).toBeVisible();
  await expect(page.locator('#daily-progress-label')).toHaveText('1/2 missões concluídas');
  await page.screenshot({ path: 'test-results/dashboard-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('login artwork and account forms remain usable on desktop and mobile', async ({ page }) => {
  const errors = await setup(page, false);
  await expect(page.locator('.auth-duo')).toBeVisible();
  await expect(page.locator('#login-email')).toBeVisible();
  await page.screenshot({ path: 'test-results/login-desktop.png', fullPage: true, animations: 'disabled' });
  await page.locator('#tab-register').click();
  await expect(page.locator('#register-name')).toBeVisible();
  await page.locator('#tab-login').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#login-password')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/login-mobile.png', fullPage: true, animations: 'disabled' });
  expect(errors).toEqual([]);
});

test('login waits for a sleeping API to wake before reporting a connection error', async ({ page }) => {
  test.setTimeout(60_000);
  await setup(page, false);
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/health')) {
      await new Promise((resolve) => setTimeout(resolve, 13_000));
      await route.fulfill({ json: { status: 'UP', application: 'ascend-api' } });
      return;
    }
    await route.fallback();
  });
  await page.locator('#login-email').fill('hunter@example.com');
  await page.locator('#login-password').fill('test-password');
  await page.locator('#login-form button[type=submit]').click();

  await expect(page.locator('#login-form button[type=submit]')).toBeDisabled();
  await expect(page.locator('#auth-message')).toContainText('não precisa clicar novamente');
  await expect(page.locator('.evolution-hero')).toBeVisible({ timeout: 25_000 });
});

test('Google login button forwards clicks to the rendered sign-in control', async ({ page }) => {
  await page.addInitScript(() => {
    window.googleButtonClicked = false;
    window.google = {
      accounts: {
        id: {
          initialize: () => {},
          renderButton: (container) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Google iframe button mock';
            button.addEventListener('click', () => { window.googleButtonClicked = true; });
            container.appendChild(button);
          }
        }
      }
    };
  });
  await setup(page, false);
  const login = page.locator('.google-login-wrap');
  await expect(login).toHaveClass(/is-configured/);
  await login.click();
  await expect.poll(() => page.evaluate(() => window.googleButtonClicked)).toBe(true);
});

test('status and progress overview are visible without the extra dashboard banner', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 768 });
  await setup(page);
  await expect(page.locator('.system-banner')).toHaveCount(0);
  await expect(page.locator('#status-title')).toBeInViewport();
  await expect(page.locator('#status-overview-title')).toBeInViewport();
  expect(await page.locator('.evolution-hero').evaluate((hero) => hero.offsetHeight)).toBeLessThan(260);
});

test('dashboard emblem fits inside its orbit and banner across desktop widths', async ({ page }) => {
  await setup(page);
  for (const width of [900, 1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.locator('#view-status .sigil-logo').evaluate((logo) => {
      const rect = element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      return { logo: rect(logo), orbit: rect(logo.closest('.sigil-orbit')), banner: rect(logo.closest('.evolution-hero')), mask: getComputedStyle(logo).maskImage };
    });
    expect(dimensions.mask).not.toBe('none');
    expect(dimensions.logo.width).toBeLessThanOrEqual(82);
    expect(dimensions.logo.left).toBeGreaterThanOrEqual(dimensions.orbit.left);
    expect(dimensions.logo.right).toBeLessThanOrEqual(dimensions.orbit.right);
    expect(dimensions.logo.top).toBeGreaterThanOrEqual(dimensions.banner.top);
    expect(dimensions.logo.right).toBeLessThanOrEqual(dimensions.banner.right);
    expect(dimensions.logo.bottom).toBeLessThanOrEqual(dimensions.banner.bottom);
  }
});

test('ASCEND wordmark and icon follow the selected appearance', async ({ page }) => {
  await setup(page);
  const wordmark = page.locator('#app-shell .topbar-brand .brand-art--wordmark');
  const icon = page.locator('#view-status .brand-art--icon');
  const loginLogo = page.locator('#auth-screen .auth-logo .brand-art--wordmark');
  await expect(wordmark).toBeVisible();
  await expect(icon).toBeVisible();
  const before = await wordmark.evaluate(el => getComputedStyle(el).backgroundImage);
  const loginColor = await loginLogo.evaluate(el => getComputedStyle(el).backgroundImage);
  const oldFavicon = await page.locator('#brand-favicon').getAttribute('href');
  await page.locator('#btn-customize').click();
  await page.locator('[data-theme-preset="gold"]').click();
  const after = await wordmark.evaluate(el => getComputedStyle(el).backgroundImage);
  expect(after).not.toBe(before);
  expect(await loginLogo.evaluate(el => getComputedStyle(el).backgroundImage)).toBe(loginColor);
  expect(await icon.evaluate(el => getComputedStyle(el).backgroundImage)).toBe(after);
  expect(await page.locator('#brand-favicon').getAttribute('href')).not.toBe(oldFavicon);
  await page.reload();
  expect(await wordmark.evaluate(el => getComputedStyle(el).backgroundImage)).toBe(after);
  expect(await loginLogo.evaluate(el => getComputedStyle(el).backgroundImage)).toBe(loginColor);
  await page.locator('#btn-theme-toggle').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  expect(await wordmark.evaluate(el => getComputedStyle(el).backgroundImage)).not.toBe(after);
});

test('profile loads account details and publishes a post', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('#app-sidebar .sidebar-link[data-view=profile]').click();
  await expect(page.locator('#profile-title')).toHaveText('Hunter Teste');
  await expect(page.locator('.ascend-profile-banner-code')).toHaveText('PROFILE SYSTEM ONLINE');
  await expect(page.locator('#profile-bio')).toHaveText('Uma jornada por dia.');
  await expect(page.locator('#profile-avatar')).toBeVisible();
  await expect.poll(() => page.locator('#profile-avatar').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#profile-progression .ascend-profile-metric')).toHaveCount(4);
  await expect(page.locator('#profile-tab-posts')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#profile-friends .ascend-profile-friend')).toHaveCount(1);
  await page.locator('#profile-tab-overview').click();
  await expect(page.locator('#profile-panel-overview')).toBeVisible();
  await expect(page.locator('#profile-overview-stats .ascend-profile-overview-card')).toHaveCount(4);
  await page.locator('#profile-tab-achievements').click();
  await expect(page.locator('#profile-panel-achievements')).toBeVisible();
  await expect(page.locator('#profile-achievements')).not.toBeEmpty();
  await page.locator('#profile-tab-achievements').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#profile-tab-statistics')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#profile-tab-posts').click();
  const profileLayout = await page.locator('.ascend-profile-layout').evaluate((layout) => {
    const banner = layout.previousElementSibling.getBoundingClientRect();
    const main = layout.querySelector('.ascend-profile-main').getBoundingClientRect();
    const side = layout.querySelector('.ascend-profile-side').getBoundingClientRect();
    return { bannerHeight: banner.height, bannerBottom: banner.bottom, mainTop: main.top, sideTop: side.top };
  });
  expect(profileLayout.bannerHeight).toBeLessThan(110);
  expect(profileLayout.mainTop).toBeGreaterThan(profileLayout.bannerBottom);
  expect(Math.abs(profileLayout.mainTop - profileLayout.sideTop)).toBeLessThan(2);
  await page.screenshot({ path: 'test-results/profile-dashboard.png', fullPage: true, animations: 'disabled' });
  await page.locator('#profile-post-content').fill('Mais um passo na jornada.');
  await page.locator('#profile-post-form button[type=submit]').click();
  await expect(page.locator('#profile-posts')).toContainText('Mais um passo na jornada.');
  await page.locator('#btn-theme-toggle').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => page.locator('#profile-title').evaluate((element) => getComputedStyle(element).color)).toBe('rgb(23, 41, 67)');
  await expect.poll(() => page.locator('.ascend-profile-main').evaluate((element) => getComputedStyle(element).backgroundImage)).toContain('rgb(255, 255, 255)');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('#view-profile').evaluate((view) => view.scrollWidth <= view.clientWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
});

test('profile discovery searches players and opens their public profile', async ({ page }) => {
  const errors = await setup(page);
  await page.route('**/api/profile/discover**', async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q');
    expect(query).toBe('Astra');
    await route.fulfill({ json: [
      { id: 2, name: 'Astra', username: 'astra-2', following: false, friendStatus: 'NONE' }
    ] });
  });

  await page.locator('#app-sidebar .sidebar-link[data-view=profile]').click();
  await page.locator('#profile-friends-disclosure summary').click();
  await page.locator('#player-search').fill('Astra');
  await expect(page.locator('#player-search-results')).toContainText('@astra-2');
  await page.locator('#player-search-results .ascend-player-row > button').first().click();
  await expect(page.locator('#profile-title')).toHaveText('Aliada ASCEND');
  expect(errors).toEqual([]);
});

test('profile sidebar keeps achievements and friends available in compact sections', async ({ page }) => {
  await setup(page);
  await page.locator('#btn-edit-avatar').click();
  const achievements = page.locator('#profile-achievements-disclosure');
  const friends = page.locator('#profile-friends-disclosure');
  await expect(achievements).not.toHaveAttribute('open');
  await expect(friends).not.toHaveAttribute('open');
  expect(await achievements.evaluate(el => el.offsetHeight)).toBeLessThan(110);
  await expect(page.locator('#profile-friend-count')).toHaveText('1 amigo');
  await achievements.locator('summary').click();
  await expect(page.locator('#profile-side-achievements')).toBeVisible();
  await achievements.getByRole('button', { name: /Ver todas as conquistas/ }).click();
  await expect(page.locator('#profile-panel-achievements')).toBeVisible();
  await friends.locator('summary').click();
  await expect(page.locator('#player-search')).toBeVisible();
  await expect(page.locator('#profile-friends .ascend-profile-friend')).toBeVisible();
});

test('profile editor updates the bio and a custom profile photo', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('#app-sidebar .sidebar-link[data-view=profile]').click();
  await page.locator('#profile-edit').click();
  await expect(page.locator('#profile-edit-dialog')).toBeVisible();
  await expect(page.locator('#profile-edit-bio')).toHaveValue('Uma jornada por dia.');
  await page.locator('#profile-edit-bio').fill('Evoluindo um passo por vez.');

  const pngDataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const context = canvas.getContext('2d');
    context.fillStyle = '#36aaff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  });
  await page.locator('#profile-image-input').setInputFiles({
    name: 'profile.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngDataUrl.split(',')[1], 'base64')
  });
  await expect(page.locator('#profile-edit-preview')).toBeVisible();
  await expect(page.locator('#profile-edit-feedback')).toBeEmpty();
  await page.locator('#profile-edit-save').click();

  await expect(page.locator('#profile-edit-dialog')).toBeHidden();
  await expect(page.locator('#profile-bio')).toHaveText('Evoluindo um passo por vez.');
  await expect(page.locator('#profile-avatar')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);

  await page.locator('#profile-edit').click();
  await expect(page.locator('#profile-edit-preview')).toBeVisible();
  await page.locator('#profile-image-remove').click();
  await expect(page.locator('#profile-edit-preview')).toBeHidden();
  await page.locator('#profile-edit-save').click();
  await expect(page.locator('#profile-avatar')).toHaveAttribute('src', /aether\.png/);
  expect(errors).toEqual([]);
});

test('profile editor stays centered and usable on desktop and mobile', async ({ page }) => {
  await setup(page);
  await page.locator('#btn-edit-avatar').click();
  await page.locator('#profile-edit').click();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 900, height: 500 }]) {
    await page.setViewportSize(viewport);
    const dialog = page.locator('#profile-edit-dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - viewport.height / 2), JSON.stringify({ viewport, box })).toBeLessThan(2);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    await expect(page.locator('#profile-edit-save')).toBeInViewport();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (viewport.width === 1440) await page.screenshot({ path: 'test-results/profile-edit-desktop.png', animations: 'disabled' });
  }
  await page.locator('#profile-edit-cancel').click();
  await page.locator('#btn-theme-toggle').click();
  await page.locator('#profile-edit').click();
  await expect(page.locator('#profile-edit-dialog')).toBeVisible();
  await expect(page.locator('#profile-edit-name')).toBeVisible();
});

test('profile shortcuts open the profile and character selection preserves unsaved edits', async ({ page }) => {
  const errors = await setup(page);
  for (const selector of ['#btn-edit-avatar', '#btn-edit-avatar-sidebar', '.sidebar-identity__profile']) {
    await page.locator('#app-sidebar [data-view=status]').click();
    await page.locator(selector).click();
    await expect(page.locator('#view-profile')).toBeVisible();
    await expect(page.locator('#profile-title')).toHaveText('Hunter Teste');
    await expect(page.locator('#avatar-onboarding')).toBeHidden();
  }
  await page.locator('#profile-edit').click();
  await page.locator('#profile-edit-bio').fill('Uma edição ainda não salva.');
  await page.locator('#profile-change-character').click();
  await expect(page.locator('#profile-edit-dialog')).toBeHidden();
  await expect(page.locator('#avatar-onboarding')).toBeVisible();
  await page.locator('#avatar-cancel').click();
  await expect(page.locator('#profile-edit-dialog')).toBeVisible();
  await expect(page.locator('#profile-edit-bio')).toHaveValue('Uma edição ainda não salva.');
  await expect(page.locator('#profile-change-character')).toBeFocused();
  await page.locator('#profile-change-character').click();
  await page.locator('[data-avatar-choice=female]').click();
  await page.locator('#avatar-confirm').click();
  await expect(page.locator('#profile-edit-dialog')).toBeVisible();
  await expect(page.locator('#profile-edit-bio')).toHaveValue('Uma edição ainda não salva.');
  await page.locator('#profile-edit-cancel').click();
  await expect(page.locator('#profile-avatar')).toHaveAttribute('src', /astra/);
  expect(errors).toEqual([]);
});

test('public player profiles show social actions without exposing private progress', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('#app-sidebar .sidebar-link[data-view=profile]').click();
  await page.locator('#profile-friends-disclosure summary').click();
  await page.locator('#profile-friends .ascend-profile-friend').click();
  await expect(page.locator('#profile-title')).toHaveText('Aliada ASCEND');
  await expect(page.locator('#profile-edit')).toBeHidden();
  await expect(page.locator('#profile-post-form')).toBeHidden();
  await expect(page.locator('#profile-follow-button')).toBeVisible();
  await expect(page.locator('#profile-follow-button')).toHaveText('Deixar de seguir');
  await expect(page.locator('#profile-friend-button')).toBeVisible();
  await expect(page.locator('#profile-friend-button')).toHaveText('Aceitar amizade');
  await expect(page.locator('#profile-level')).toContainText('disponível apenas no seu perfil');
  await page.locator('#profile-follow-button').click();
  await expect(page.locator('#profile-follow-button')).toHaveText('Seguir jogador');
  await page.locator('#profile-friend-button').click();
  await expect(page.locator('#profile-friend-button')).toHaveText('Remover amizade');
  await page.locator('#profile-tab-achievements').click();
  await expect(page.locator('#profile-achievements')).toContainText('não são exibidas neste perfil');
  expect(errors).toEqual([]);
});

test('new accounts choose an avatar before dashboard and can change it later', async ({ page }) => {
  const errors = await setup(page, false, false);
  await page.locator('#login-email').fill('new-hunter@example.com');
  await page.locator('#login-password').fill('test-password');
  await page.locator('#login-form button[type=submit]').click();

  await expect(page.locator('#avatar-onboarding')).toBeVisible();
  await expect(page.locator('#app-shell')).toBeHidden();
  await expect(page.locator('#avatar-confirm')).toBeDisabled();
  await expect(page.locator('#avatar-title')).toHaveText('ESCOLHA SUA ESSÊNCIA');
  const aether = page.locator('[data-avatar-choice="male"] img');
  await expect(aether).toHaveAttribute('src', 'assets/aether.png');
  await expect.poll(() => aether.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  const aetherBackgroundAlpha = await aether.evaluate(async (image) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let transparentPixels = 0;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] === 0) transparentPixels += 1;
    }
    return transparentPixels;
  });
  expect(aetherBackgroundAlpha).toBeGreaterThan(500000);
  await expect(page.locator('[data-avatar-choice="female"] img')).toHaveAttribute('src', 'assets/astra.png');

  await page.locator('[data-avatar-choice="male"]').click();
  await expect(page.locator('#avatar-confirm')).toBeEnabled();
  const firstSave = page.waitForRequest((request) => request.url().endsWith('/auth/avatar') && request.method() === 'PUT');
  await page.locator('#avatar-confirm').click();
  expect((await firstSave).postDataJSON()).toEqual({ avatar: 'male' });
  await expect(page.locator('#app-shell')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.player-avatar img')).toHaveAttribute('src', /\/assets\/aether(?:-[\w-]+)?\.png(?:\?.*)?$/);
  await expect.poll(() => page.locator('.user-avatar--topbar img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#btn-edit-avatar').click();
  await expect(page.locator('#view-profile')).toBeVisible();
  await expect(page.locator('#avatar-onboarding')).toBeHidden();
  await page.locator('#profile-edit').click();
  await page.locator('#profile-change-character').click();
  await expect(page.locator('#avatar-onboarding')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const femaleChoiceBounds = await page.locator('[data-avatar-choice="female"]').boundingBox();
  expect(femaleChoiceBounds.x).toBeGreaterThanOrEqual(0);
  expect(femaleChoiceBounds.x + femaleChoiceBounds.width).toBeLessThanOrEqual(390);
  await expect(page.locator('[data-avatar-choice="male"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-avatar-choice="female"]').click();
  const secondSave = page.waitForRequest((request) => request.url().endsWith('/auth/avatar') && request.method() === 'PUT');
  await page.locator('#avatar-confirm').click();
  expect((await secondSave).postDataJSON()).toEqual({ avatar: 'female' });
  await expect(page.locator('#avatar-onboarding')).toBeHidden();
  await expect(page.locator('#profile-edit-dialog')).toBeVisible();
  await page.locator('#profile-edit-cancel').click();
  await expect(page.locator('.player-avatar img')).toHaveAttribute('src', /\/assets\/astra(?:-[\w-]+)?\.png(?:\?.*)?$/);
  await expect(page.locator('.user-avatar--topbar img')).toHaveAttribute('src', /\/assets\/astra(?:-[\w-]+)?\.png(?:\?.*)?$/);
  await page.reload();
  await expect(page.locator('#app-shell')).toBeVisible();
  await expect(page.locator('#avatar-onboarding')).toBeHidden();
  await expect(page.locator('.player-avatar img')).toHaveAttribute('src', /\/assets\/astra(?:-[\w-]+)?\.png(?:\?.*)?$/);
  expect(errors).toEqual([]);
});

test('mission filters, empty state and confirmed completion', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('.hero-actions [data-navigate=missions]').click();
  await page.locator('#mission-search').fill('revisao');
  await expect(page.locator('#missions-list .mission-card:visible')).toHaveCount(1);
  await page.locator('#mission-search').fill('not-found');
  await expect(page.locator('#mission-empty')).toBeVisible();
  await page.locator('#mission-clear').click();
  await page.locator('#mission-filter').selectOption('pending');
  await expect(page.locator('#missions-list .mission-card:visible')).toHaveCount(1);
  await page.locator('#missions-list .mission-card:visible button').click();
  await expect(page.locator('#mission-results')).toHaveText('0 de 2 missões · 2 concluídas');
  await page.locator('#mission-filter').selectOption('done');
  await expect(page.locator('#missions-list .mission-card:visible')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('notification sound plays for system and message alerts and respects message preferences', async ({ page }) => {
  await page.addInitScript(() => {
    window.notificationSounds = [];
    HTMLMediaElement.prototype.play = function () {
      window.notificationSounds.push(this.src);
      return Promise.resolve();
    };
  });
  const errors = await setup(page);
  let rows = [];
  await page.route('**/api/connect/conversations', route => route.fulfill({ json: rows }));
  await page.locator('#btn-toggle-popup').click();
  expect(await page.evaluate(() => window.notificationSounds.length)).toBe(0);
  await page.locator('#popup-close').click();
  await page.locator('.hero-actions [data-navigate=missions]').click();
  await page.locator('#mission-filter').selectOption('pending');
  await page.locator('#missions-list .mission-card:visible button').click();
  await expect.poll(() => page.evaluate(() => window.notificationSounds.length)).toBe(1);
  expect(await page.evaluate(() => window.notificationSounds[0])).toContain('notificacao-ascend');

  await page.locator('#app-sidebar [data-view=connect]').click();
  await expect(page.locator('#connect-list')).toContainText('Nenhuma conversa');
  rows = [{ id: 8, userId: 2, name: 'Amiga', username: 'amiga', unread: 1, updatedAt: new Date().toISOString(), lastMessage: { id: 10, senderId: 2, content: 'Olá!' } }];
  await expect(page.locator('#connect-toast')).toBeVisible({ timeout: 12000 });
  await expect.poll(() => page.evaluate(() => window.notificationSounds.length)).toBe(2);
  await page.locator('#connect-notifications').uncheck();
  rows = [{ ...rows[0], unread: 2, lastMessage: { id: 11, senderId: 2, content: 'Nova mensagem' } }];
  await expect(page.locator('#connect-list')).toContainText('Nova mensagem', { timeout: 12000 });
  expect(await page.evaluate(() => window.notificationSounds.length)).toBe(2);
  expect(errors).toEqual([]);
});

test('command palette, history and all screens', async ({ page }) => {
  const errors = await setup(page);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#command-dialog')).toBeVisible();
  await page.locator('#command-search').fill('calendario');
  await page.keyboard.press('Enter');
  await expect(page.locator('#view-calendar')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#view-status')).toBeVisible();
  await page.goForward();
  await expect(page.locator('#view-calendar')).toBeVisible();
  for (const view of ['missions', 'training', 'studies', 'calendar', 'vault', 'shop', 'ai', 'inventory', 'achievements', 'ranking']) {
    await page.locator(`#app-sidebar .sidebar-link[data-view=${view}]`).click();
    await expect(page.locator(`#view-${view}`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (['missions', 'training', 'studies', 'calendar', 'shop'].includes(view)) {
      await page.screenshot({ path: `test-results/reference-${view}.png`, fullPage: true, animations: 'disabled' });
    }
  }
  await page.locator('#btn-theme-toggle').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  await page.locator('#app-sidebar .sidebar-link[data-view=calendar]').click();
  await page.screenshot({ path: 'test-results/calendar-light.png', fullPage: true, animations: 'disabled' });
  expect(errors).toEqual([]);
});

test('timer follows elapsed time, pauses and separates breaks from focus', async ({ page }) => {
  await setup(page);
  await page.locator('[data-navigate=studies]').click();
  await page.clock.install();
  await page.locator('[data-focus-minutes="50"]').click();
  await expect(page.locator('#timer-display')).toHaveText('50:00');
  await page.locator('#btn-start').click();
  await page.clock.fastForward(61000);
  await expect(page.locator('#timer-display')).toHaveText('48:59');
  await page.locator('#btn-start').click();
  await page.clock.fastForward(120000);
  await expect(page.locator('#timer-display')).toHaveText('48:59');
  await page.locator('#btn-start').click();
  await page.clock.fastForward(50 * 60000);
  await expect(page.locator('#cycle-count')).toHaveText('1');
  await page.locator('[data-focus-minutes="5"]').click();
  await page.locator('#btn-start').click();
  await page.clock.fastForward(5 * 60000);
  await expect(page.locator('#cycle-count')).toHaveText('1');
  await expect(page.locator('#focus-feedback')).toContainText('Pausa concluída');
});

test('mobile drawer, search and reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await setup(page);
  await page.screenshot({ path: 'test-results/dashboard-mobile.png', fullPage: true });
  await page.locator('.mobile-tabbar .mobile-nav-link[data-view=missions]').click();
  await expect(page.locator('#view-missions')).toBeVisible();
  await page.locator('#btn-command').click();
  await page.locator('#command-search').fill('estudos');
  await page.locator('.command-result').first().click();
  await expect(page.locator('#view-studies')).toBeVisible();
  for (const view of ['training', 'calendar', 'vault', 'shop', 'ai', 'inventory', 'achievements', 'ranking']) {
    await navigateOnMobile(page, view);
    await expect(page.locator(`#view-${view}`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.app-view.active').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  expect(errors).toEqual([]);
});

test('offline indicator and session cleanup', async ({ page, context }) => {
  await setup(page);
  await context.setOffline(true);
  await expect(page.locator('#connection-notice')).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator('#connection-notice')).toBeHidden();
  await page.locator('#btn-logout').click();
  await expect(page.locator('#auth-screen')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ascend.auth.token.2026-04-27-reset-1'))).toBeNull();
});

test('unavailable configured API shows connection error without switching servers', async ({ page }) => {
  const requestedOrigins = [];
  await page.route('**/api/**', async (route) => {
    requestedOrigins.push(new URL(route.request().url()).origin);
    await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
  });
  await page.goto('/?apiBase=http://127.0.0.1:8081/api');
  await page.locator('#login-email').fill('connection-test@example.invalid');
  await page.locator('#login-password').fill('not-a-real-password');
  await page.locator('#login-form button[type=submit]').click();
  await expect(page.locator('#auth-message')).toContainText('Não foi possível conectar ao servidor');
  await expect(page.locator('#login-form button[type=submit]')).toBeEnabled();
  expect(requestedOrigins).toEqual(['http://127.0.0.1:8081']);
});

test('compact layouts keep settings usable and cards free of internal overflow', async ({ page }) => {
  const errors = await setup(page);
  for (const width of [1440, 390, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['training', 'studies', 'shop']) {
      if (width <= 560) await navigateOnMobile(page, view);
      else await page.locator(`#app-sidebar .sidebar-link[data-view=${view}]`).click();
      const dimensions = await page.locator('.main-content').evaluate((el) => ({
        scroll: el.scrollWidth, client: el.clientWidth, overflow: getComputedStyle(el).overflowY,
      }));
      expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client + 1);
      expect(dimensions.overflow).toBe('visible');
      if (view === 'shop') {
        const card = page.locator('.shop-item').first();
        expect(await card.evaluate((el) => getComputedStyle(el).flexDirection)).toBe('column');
        expect((await card.boundingBox()).width).toBeGreaterThan(240);
      }
      if (width === 1440 || width === 390) await page.screenshot({ path: `test-results/${view}-${width}.png`, fullPage: true, animations: 'disabled' });
    }
  }
  await page.locator('#app-sidebar .sidebar-link[data-view=training]').click();
  await expect(page.locator('#planner-form')).toBeHidden();
  await page.locator('#planner-title').click();
  await expect(page.locator('#planner-goals')).toBeVisible();
  await page.locator('#planner-goals').fill('Treinar com constância');
  await page.locator('.routine-extra summary').click();
  await expect(page.locator('#planner-available')).toBeVisible();
  await page.locator('#planner-available').fill('60');
  const request = page.waitForRequest((r) => r.url().endsWith('/planner') && r.method() === 'POST');
  await page.locator('#planner-submit').click();
  expect((await request).postDataJSON().primaryGoals).toBe('Treinar com constância');
  await expect(page.locator('#planner-status-chip')).toHaveText('PRONTO');
  expect(errors).toEqual([]);
});

test('calendar saves and edits personal activities', async ({ page }) => {
  await setup(page);
  let events = [];
  await page.route('**/api/calendar/events**', async route => {
    const method = route.request().method();
    if (method === 'POST') { const event = {...route.request().postDataJSON(), id: 1}; events.push(event); return route.fulfill({json:event}); }
    if (method === 'PUT') { events[0] = {...route.request().postDataJSON(), id:1}; return route.fulfill({json:events[0]}); }
    if (method === 'DELETE') { events=[]; return route.fulfill({status:204, body:''}); }
    return route.fulfill({json:events});
  });
  await page.locator('#app-sidebar .sidebar-link[data-view=calendar]').click();
  await page.locator('#calendar-add').click();
  await page.locator('#calendar-event-form [name=title]').fill('Consulta');
  await page.locator('#calendar-event-form [name=startTime]').fill('09:00');
  await page.locator('#calendar-event-form [name=endTime]').fill('10:00');
  await page.locator('#calendar-event-form [name=reminderMinutes]').fill('15');
  await page.locator('#calendar-event-form button[type=submit]').click();
  await expect(page.locator('.agenda-item').filter({hasText:'Consulta'})).toBeVisible();
  await page.reload();
  await page.locator('#app-sidebar .sidebar-link[data-view=calendar]').click();
  await expect(page.locator('.agenda-item').filter({hasText:'Consulta'})).toBeVisible();
  await page.locator('.agenda-item').filter({hasText:'Consulta'}).getByText('Editar').click();
  await page.locator('#calendar-event-form [name=startTime]').fill('08:00');
  await page.locator('#calendar-event-form button[type=submit]').click();
  await expect(page.locator('.agenda-item').filter({hasText:'Consulta'})).toContainText('08:00');
  expect(events[0].reminderMinutes).toBe(15);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('.agenda-item').filter({hasText:'Consulta'}).getByText('Excluir').click();
  await expect(page.locator('.agenda-item').filter({hasText:'Consulta'})).toHaveCount(0);
});

test('calendar event dialog stays readable and fits on mobile in the light theme', async ({ page }) => {
  await setup(page);
  await page.locator('#btn-theme-toggle').click();
  await page.locator('#app-sidebar .sidebar-link[data-view=calendar]').click();
  await page.setViewportSize({width:390,height:844});
  await page.locator('#calendar-add').click();
  const dialog = page.locator('#calendar-event-dialog');
  await expect(dialog).toBeVisible();
  const result = await dialog.evaluate(el => {
    const style = getComputedStyle(el), rect = el.getBoundingClientRect();
    const rgb = value => value.match(/\d+/g).slice(0, 3).map(Number);
    const luminance = value => rgb(value).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum,v,i) => sum + v * [0.2126,0.7152,0.0722][i],0);
    const a=luminance(style.color), b=luminance(style.backgroundColor);
    return {contrast:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05), left:rect.left, right:rect.right, width:innerWidth};
  });
  expect(result.contrast).toBeGreaterThan(4.5);
  expect(result.left).toBeGreaterThanOrEqual(0);
  expect(result.right).toBeLessThanOrEqual(result.width);
});
