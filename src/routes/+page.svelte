<script>
  import { onMount, tick } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { base } from '$app/paths';
  import { lang } from '$lib/stores/lang.svelte.js';
  import {
    copy,
    projects,
    team,
    reelRows,
    manifestoTokens,
  } from '$lib/data/studio.js';
  import {
    startMotion,
    onFrame,
    onResize,
    refreshMotion,
    scrollToTarget,
    setScrollLocked,
    reveal,
    scrollProgress,
    countUp,
    marquee,
    cursorFollower,
    clamp,
    prefersReducedMotion,
  } from '$lib/actions/motion.js';

  // All copy lives in src/lib/data/studio.js — edit text there, not here.
  const t = $derived(copy[lang.current]);
  const work = $derived(
    projects.map((p) => {
      const text = t.work.projects[p.id];
      // Keep "·" and "×" on the first line when a title wraps, and keep the
      // year on the same line as the word before it
      const title = text.title.replace(/ ([·×]) /g, '\u00a0$1 ');
      const category = text.category.replace(/ · /g, '\u00a0· ');
      const label = `${category}\u00a0·\u00a0${p.year}`;
      return { ...p, ...text, title, label };
    })
  );
  const people = $derived(team.map((m) => ({ ...m, ...t.team.members[m.id] })));
  const words = $derived(manifestoTokens(t.about.manifesto, lang.current));
  const badge = $derived(t.hero.badge.toUpperCase());
  // The tapes hold three identical sets of words (see `marquee`)
  const tapeCopies = [0, 1, 2];

  /** Files in static/ need the base path; outside links pass through. */
  const asset = (path) =>
    path.startsWith('/') ? `${base}${encodeURI(path)}` : path;
  const pad = (n) => String(n).padStart(2, '0');

  // Elements the scroll engine reads from and writes to
  let heroEl = $state();
  let heroVideoEl = $state();
  let progressEl = $state();
  let navLinksEl = $state();
  let chapterEls = $state([]);
  let cardEls = $state([]);
  let dialogEl = $state();
  let sheetEl = $state();

  // Interface state
  let scrolled = $state(false);
  let heroPaused = $state(false);
  let activeSection = $state('');
  let menuOpen = $state(false);
  let selected = $state(null); // index of the project open in the viewer
  let hoveredService = $state(-1);
  let formState = $state('idle'); // 'idle' | 'submitting' | 'success' | 'error'

  const current = $derived(selected === null ? null : work[selected]);
  const upNext = $derived(
    selected === null ? null : work[(selected + 1) % work.length]
  );

  // Pill that slides behind the active nav link
  let indicatorX = $state(0);
  let indicatorWidth = $state(0);
  let indicatorOn = $state(false);
  $effect(() => {
    const id = activeSection;
    void lang.current; // labels change width when the language changes
    const link = id ? navLinksEl?.querySelector(`a[href="#${id}"]`) : null;
    indicatorOn = !!link;
    if (link) {
      indicatorX = link.offsetLeft;
      indicatorWidth = link.offsetWidth;
    }
  });

  onMount(() => {
    const reduce = prefersReducedMotion();
    const root = document.documentElement;
    if (reduce) {
      heroVideoEl?.pause();
      heroPaused = true;
    } else {
      root.classList.add('motion-ready');
    }
    const stopMotion = startMotion();

    // ----- Measurements: on load, resize, font load and language switch -----
    let docHeight = 0;
    let sectionTops = [];
    let chapterTops = [];

    const measure = () => {
      docHeight = root.scrollHeight;
      sectionTops = copy.en.nav.links.map(({ id }) => {
        const el = document.getElementById(id);
        const top = el ? el.getBoundingClientRect().top + window.scrollY : 0;
        return { id, top };
      });
      chapterTops = chapterEls.map((el) =>
        el ? parseFloat(getComputedStyle(el).top) || 0 : 0
      );
    };
    measure();
    const offResize = onResize(measure);

    // ----- Every frame the page scrolls -----
    let heroOnScreen = true;
    const chapterPlaying = [];

    const setChapterPlaying = (i, play) => {
      if (chapterPlaying[i] === play) return;
      chapterPlaying[i] = play;
      for (const video of chapterEls[i]?.querySelectorAll('video') ?? []) {
        if (play) video.play().catch(() => {});
        else video.pause();
      }
    };

    const update = (v) => {
      if (!v.changed) return;

      // Read every position first, then write: interleaving reads and writes
      // would make the browser recompute styles several times per frame.
      const heroRect = heroEl?.getBoundingClientRect();
      const chapterRects = chapterEls.map((el) => el?.getBoundingClientRect());

      // Nav: solid background, reading progress, active link
      scrolled = v.y > 8;
      const max = docHeight - v.height;
      if (progressEl) {
        const ratio = max > 0 ? clamp(v.y / max) : 0;
        progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      const probe = v.y + v.height * 0.4;
      let active = '';
      for (const section of sectionTops) {
        if (section.top <= probe) active = section.id;
      }
      activeSection = active;

      // Hero: the headline lifts away and the video pushes in as it leaves
      if (heroRect) {
        const onScreen = heroRect.bottom > 0;
        if (onScreen !== heroOnScreen) {
          heroOnScreen = onScreen;
          if (!onScreen) heroVideoEl?.pause();
          else if (!heroPaused) heroVideoEl?.play().catch(() => {});
        }
        if (onScreen && !reduce) {
          const p = clamp(-heroRect.top / Math.max(1, heroRect.height));
          heroEl.style.setProperty('--p', p.toFixed(4));
        }
      }

      // Work: each card sinks back as the next one slides over it
      for (let i = 0; i < chapterEls.length; i++) {
        const el = chapterEls[i];
        const rect = chapterRects[i];
        if (!el || !rect) continue;
        const next = chapterRects[i + 1];
        let q = 0;
        if (next) {
          const stick = chapterTops[i + 1] ?? 0;
          q = clamp((v.height - next.top) / Math.max(1, v.height - stick));
        }
        el.style.setProperty('--q', q.toFixed(4));
        const visible = rect.top < v.height && rect.bottom > 0 && q < 0.9;
        setChapterPlaying(i, !reduce && selected === null && visible);
      }
    };
    const offFrame = onFrame(update);

    return () => {
      offFrame();
      offResize();
      stopMotion();
      root.classList.remove('motion-ready');
    };
  });

  // ----- Navigation -----
  function goTo(id, event) {
    event?.preventDefault();
    if (menuOpen) {
      menuOpen = false;
      setScrollLocked(false);
    }
    if (id === 'top') {
      scrollToTarget(0);
      return;
    }
    const el = document.getElementById(id);
    if (el) scrollToTarget(el);
  }

  function toggleMenu() {
    menuOpen = !menuOpen;
    setScrollLocked(menuOpen);
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && menuOpen) toggleMenu();
  }

  // Crossfade the whole page when switching languages (View Transitions API)
  async function switchLang() {
    const apply = async () => {
      lang.toggle();
      await tick();
    };
    if (document.startViewTransition && !prefersReducedMotion()) {
      await document.startViewTransition(apply).updateCallbackDone;
    } else {
      await apply();
    }
    refreshMotion();
  }

  function toggleHeroVideo() {
    heroPaused = !heroPaused;
    if (heroPaused) heroVideoEl?.pause();
    else heroVideoEl?.play().catch(() => {});
  }

  // ----- Project viewer: grows out of the card or video that opened it -----
  let origin = null;
  let closing = false;
  const easeSheet = 'cubic-bezier(0.76, 0, 0.24, 1)';

  const clipFor = (rect) => {
    const right = window.innerWidth - rect.right;
    const bottom = window.innerHeight - rect.bottom;
    return `inset(${rect.top}px ${right}px ${bottom}px ${rect.left}px round 24px)`;
  };
  const onScreen = (rect) =>
    rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;

  async function openProject(index, from, videoIndex = null) {
    selected = index;
    origin = from;
    await tick();
    dialogEl.showModal();
    setScrollLocked(true);
    refreshMotion(); // pauses the card previews behind the viewer
    sheetEl.scrollTop = 0;

    if (!prefersReducedMotion() && origin) {
      sheetEl.animate(
        {
          clipPath: [
            clipFor(origin.getBoundingClientRect()),
            'inset(0px 0px 0px 0px round 0px)',
          ],
        },
        { duration: 850, easing: easeSheet }
      );
    }
    if (videoIndex !== null) {
      const video = sheetEl.querySelectorAll('.case-video video')[videoIndex];
      video?.parentElement.scrollIntoView({
        block: 'nearest',
        inline: 'center',
      });
      video?.play().catch(() => {});
    }
  }

  async function closeProject() {
    if (closing || !dialogEl?.open) return;
    closing = true;
    sheetEl.querySelectorAll('video').forEach((video) => video.pause());
    if (!prefersReducedMotion()) {
      const rect = origin?.getBoundingClientRect();
      const keyframes =
        rect && onScreen(rect)
          ? {
              clipPath: ['inset(0px 0px 0px 0px round 0px)', clipFor(rect)],
            }
          : { opacity: [1, 0], transform: ['none', 'translateY(3%)'] };
      await sheetEl
        .animate(keyframes, {
          duration: 650,
          easing: easeSheet,
          fill: 'forwards',
        })
        .finished.catch(() => {});
    }
    dialogEl.close();
  }

  function onDialogClose() {
    closing = false;
    selected = null;
    for (const animation of sheetEl?.getAnimations() ?? []) animation.cancel();
    setScrollLocked(false);
    refreshMotion(); // lets the card previews play again
  }

  function onDialogCancel(event) {
    // Escape: run the closing animation instead of vanishing
    event.preventDefault();
    closeProject();
  }

  async function nextProject() {
    sheetEl.querySelectorAll('video').forEach((video) => video.pause());
    selected = (selected + 1) % work.length;
    origin = cardEls[selected];
    await tick();
    sheetEl.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function pauseOthers(event) {
    sheetEl?.querySelectorAll('video').forEach((video) => {
      if (video !== event.currentTarget) video.pause();
    });
  }

  // ----- Contact form -----
  async function submitForm(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    formState = 'submitting';
    try {
      const response = await fetch(
        'https://formsubmit.co/ajax/xiaohuaw765@gmail.com',
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: data,
        }
      );
      formState = response.ok ? 'success' : 'error';
    } catch {
      formState = 'error';
    }
  }

  // ----- Footer wordmark: a neon spotlight follows the pointer -----
  function followPointer(event) {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }
</script>

<svelte:head>
  <title>{t.meta.title}</title>
  <meta name="description" content={t.meta.description} />
</svelte:head>

<svelte:window onkeydown={onKeydown} />

<div class="studio">
  <!-- ===== NAV ===== -->
  <header class="nav" class:is-scrolled={scrolled || menuOpen}>
    <div class="nav-inner">
      <a
        class="nav-logo"
        href="#top"
        aria-label={t.nav.home}
        onclick={(e) => goTo('top', e)}
      >
        <span>CAY’S STUDIO</span>
      </a>

      <nav class="nav-links" aria-label="Primary" bind:this={navLinksEl}>
        <span
          class="nav-indicator"
          class:is-on={indicatorOn}
          style="transform: translateX({indicatorX}px); width: {indicatorWidth}px"
          aria-hidden="true"
        ></span>
        {#each t.nav.links as link (link.id)}
          <a
            href="#{link.id}"
            class:is-active={activeSection === link.id}
            aria-current={activeSection === link.id ? 'true' : undefined}
            onclick={(e) => goTo(link.id, e)}>{link.label}</a
          >
        {/each}
      </nav>

      <div class="nav-actions">
        <button
          class="lang"
          type="button"
          aria-label={t.nav.switchLabel}
          onclick={switchLang}
        >
          <span
            class="lang-thumb"
            class:is-zh={lang.current === 'zh'}
            aria-hidden="true"
          ></span>
          <span class="lang-option" class:is-on={lang.current === 'en'}>EN</span
          >
          <span class="lang-option" class:is-on={lang.current === 'zh'}>中</span
          >
        </button>
        <a class="nav-cta" href="#contact" onclick={(e) => goTo('contact', e)}
          >{t.nav.cta}</a
        >
        <button
          class="nav-burger"
          class:is-open={menuOpen}
          type="button"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? t.nav.close : t.nav.menu}
          onclick={toggleMenu}
        >
          <span></span>
          <span></span>
        </button>
      </div>
    </div>
    <span class="nav-progress" bind:this={progressEl} aria-hidden="true"></span>
  </header>

  {#if menuOpen}
    <div class="menu" transition:fade={{ duration: 350 }}>
      <nav class="menu-links" aria-label="Mobile">
        {#each t.nav.links as link, i (link.id)}
          <a
            href="#{link.id}"
            onclick={(e) => goTo(link.id, e)}
            in:fly={{
              y: 48,
              duration: 800,
              delay: 60 + i * 70,
              easing: cubicOut,
            }}>{link.label}</a
          >
        {/each}
      </nav>
      <p class="menu-foot" in:fade={{ delay: 400, duration: 500 }}>
        {t.footer.tagline} · {t.footer.copy}
      </p>
    </div>
  {/if}

  <div class="page">
    <!-- ===== HERO ===== -->
    <section class="hero" id="top" bind:this={heroEl}>
      <div class="hero-media" aria-hidden="true">
        <video
          class="hero-video"
          bind:this={heroVideoEl}
          src="{base}/hero-reel.mp4"
          poster="{base}/hero-reel.jpg"
          autoplay
          muted
          loop
          playsinline
        ></video>
      </div>
      <div class="hero-shade" aria-hidden="true"></div>

      <div class="hero-content">
        <!-- The brand name is the same in both languages -->
        <h1 class="hero-title" lang="en">
          <span class="hero-line"><span style="--i: 0">CAY’S</span></span>
          <span class="hero-line"><span style="--i: 1">STUDIO</span></span>
        </h1>
        <p class="hero-tagline intro" style="--i: 2">{t.hero.tagline}</p>
        <div class="hero-ctas intro" style="--i: 3">
          <a class="btn btn--acid" href="#work" onclick={(e) => goTo('work', e)}
            >{t.hero.cta1}</a
          >
          <a
            class="btn btn--outline"
            href="#contact"
            onclick={(e) => goTo('contact', e)}>{t.hero.cta2}</a
          >
        </div>
      </div>

      <!-- A round sticker in the corner; its ring of text slowly spins -->
      <div class="hero-badge" aria-hidden="true">
        <svg class="badge-ring" viewBox="0 0 200 200">
          <defs>
            <path
              id="badge-ring"
              d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0"
            />
          </defs>
          <text class="badge-text">
            <textPath href="#badge-ring" textLength="448" lengthAdjust="spacing"
              >CAY’S STUDIO ✦ {badge} ✦ CAY’S STUDIO ✦ {badge} ✦</textPath
            >
          </text>
        </svg>
        <svg class="badge-play" viewBox="0 0 24 24"
          ><path d="M8 5.5v13l11-6.5z" /></svg
        >
      </div>

      <button
        class="hero-pause"
        type="button"
        aria-label={heroPaused ? t.hero.play : t.hero.pause}
        onclick={toggleHeroVideo}
      >
        {#if heroPaused}
          <svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M8 5.5v13l11-6.5z" /></svg
          >
        {:else}
          <svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg
          >
        {/if}
      </button>
    </section>

    <!-- ===== TAPES: two crossed strips of moving type (decorative) ===== -->
    <div class="tapes" aria-hidden="true">
      <div class="tape tape--pink" use:marquee={{ direction: 1, speed: 34 }}>
        <div class="tape-track">
          {#each tapeCopies as c (c)}
            {#each [...t.services.items, ...t.services.items] as item, i (i)}
              <span class="tape-item">{item}</span><span class="tape-star"
                >✦</span
              >
            {/each}
          {/each}
        </div>
      </div>
      <div class="tape tape--acid" use:marquee={{ direction: -1, speed: 48 }}>
        <div class="tape-track">
          {#each tapeCopies as c (c)}
            {#each [...t.hero.steps, ...t.hero.steps, ...t.hero.steps] as step, i (i)}
              <span class="tape-item">{step}</span><span class="tape-star"
                >✦</span
              >
            {/each}
          {/each}
        </div>
      </div>
    </div>

    <!-- ===== ABOUT ===== -->
    <section class="about" id="about">
      <div class="wrap">
        <p class="eyebrow" use:reveal>{t.about.label}</p>
        <p
          class="manifesto"
          style="--n: {words.length}"
          use:scrollProgress={{ start: 0.85, end: 0.62 }}
        >
          {#each words as word, i (i)}<span
              class="word"
              class:hl={word.hl}
              style="--i: {i}">{word.text}</span
            >{lang.current === 'en' ? ' ' : ''}{/each}
        </p>

        <div class="stats">
          {#each t.about.stats as stat, i (i)}
            <div class="stat" use:reveal style="--reveal-delay: {i * 120}ms">
              <p class="stat-value">
                {stat.prefix ?? ''}<span use:countUp={{ value: stat.value }}
                  >{stat.value}</span
                >{stat.suffix ?? ''}
              </p>
              <p class="stat-label">{stat.label}</p>
            </div>
          {/each}
        </div>
      </div>
    </section>

    <!-- ===== FILM STRIP (decorative) ===== -->
    <div class="reel" aria-hidden="true">
      {#each reelRows as row, r (r)}
        <div
          class="reel-row"
          use:marquee={{ direction: r === 0 ? -1 : 1, speed: 26 + r * 10 }}
        >
          <div class="reel-track">
            {#each [...row, ...row, ...row] as src, i (i)}
              <figure class="reel-tile">
                <img
                  src={asset(src)}
                  alt=""
                  width="360"
                  height="640"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            {/each}
          </div>
        </div>
      {/each}
    </div>

    <!-- ===== WORK ===== -->
    <section class="work" id="work">
      <div class="wrap">
        <header class="section-head">
          <p class="eyebrow eyebrow--pink" use:reveal>{t.work.label}</p>
          <h2 class="h-section" use:reveal style="--reveal-delay: 80ms">
            {t.work.heading}
          </h2>
          <p class="lead" use:reveal style="--reveal-delay: 160ms">
            {t.work.intro}
          </p>
        </header>

        <div class="chapters">
          {#each work as project, i (project.id)}
            <article
              class="chapter"
              data-accent={project.accent}
              style="--i: {i}"
              bind:this={chapterEls[i]}
            >
              <div
                class="chapter-card"
                class:is-row={project.videos.length > 3}
                bind:this={cardEls[i]}
              >
                <div class="chapter-info">
                  <div>
                    <p class="chapter-kicker">
                      <span class="chapter-index"
                        >{pad(i + 1)} / {pad(work.length)}</span
                      >
                      <span class="tag">{project.label}</span>
                    </p>
                    <h3 class="chapter-title">{project.title}</h3>
                  </div>
                  <div>
                    <p class="chapter-desc">{project.desc}</p>
                    <div class="chapter-actions">
                      <button
                        class="btn btn--light"
                        type="button"
                        onclick={() => openProject(i, cardEls[i])}
                        >{t.work.open}<span class="chev" aria-hidden="true"
                          >›</span
                        ></button
                      >
                      <span class="chapter-count"
                        >{project.videos.length} {t.work.videos}</span
                      >
                      {#if project.link}
                        <a
                          class="btn-link"
                          href={project.link}
                          target="_blank"
                          rel="noopener noreferrer">{project.linkLabel} ↗</a
                        >
                      {/if}
                    </div>
                  </div>
                </div>

                <div class="chapter-media">
                  {#each project.videos as video, j (video.src)}
                    <button
                      class="clip"
                      type="button"
                      style="--offset: {j % 2}"
                      data-cursor={t.work.play}
                      aria-label="{t.work.playVideo} {j + 1} · {project.title}"
                      onclick={(e) => openProject(i, e.currentTarget, j)}
                    >
                      <video
                        src={asset(video.preview)}
                        poster={asset(video.poster)}
                        muted
                        loop
                        playsinline
                        preload="none"
                      ></video>
                      <span class="clip-play" aria-hidden="true">
                        <svg viewBox="0 0 24 24"
                          ><path d="M8 5.5v13l11-6.5z" /></svg
                        >
                      </span>
                    </button>
                  {/each}
                </div>

                <div class="chapter-shade" aria-hidden="true"></div>
              </div>
            </article>
          {/each}
        </div>

        <div class="work-more" use:reveal>
          <p>{t.work.more.body}</p>
          <a
            class="btn btn--ink"
            href="#contact"
            onclick={(e) => goTo('contact', e)}>{t.work.more.cta}</a
          >
        </div>
      </div>
    </section>

    <!-- ===== SERVICES ===== -->
    <section class="services" id="services">
      <div class="wrap">
        <header class="section-head">
          <p class="eyebrow eyebrow--cyan" use:reveal>{t.services.label}</p>
          <h2 class="h-section" use:reveal style="--reveal-delay: 80ms">
            {t.services.heading}
          </h2>
          <p class="lead" use:reveal style="--reveal-delay: 160ms">
            {t.services.intro}
          </p>
        </header>

        <ol class="service-list" onpointerleave={() => (hoveredService = -1)}>
          {#each t.services.items as item, i (i)}
            <li
              class="service"
              class:is-hover={hoveredService === i}
              use:reveal
              style="--reveal-delay: {i * 90}ms"
              onpointerenter={() => (hoveredService = i)}
            >
              <span class="service-index">{pad(i + 1)}</span>
              <span class="service-name">{item}</span>
            </li>
          {/each}
        </ol>
      </div>
    </section>

    <!-- ===== TEAM ===== -->
    <section class="team" id="team">
      <div class="wrap">
        <header class="section-head">
          <p class="eyebrow" use:reveal>{t.team.label}</p>
          <h2 class="h-section" use:reveal style="--reveal-delay: 80ms">
            {t.team.heading}
          </h2>
        </header>

        <div class="team-grid">
          {#each people as member, i (member.id)}
            <article
              class="member"
              use:reveal
              style="--reveal-delay: {(i % 3) * 110}ms"
            >
              <div class="member-photo">
                <img
                  src={asset(member.photo)}
                  alt={member.name}
                  loading="lazy"
                  decoding="async"
                  style="object-position: {member.photoPosition}; --zoom: {member.photoScale}"
                />
              </div>
              <div class="member-meta">
                <div>
                  <h3 class="member-name">{member.name}</h3>
                  <p class="member-role">{member.role}</p>
                </div>
                <a
                  class="member-link"
                  href={asset(member.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                  >{member.linkLabel ?? t.team.visitSite}<span
                    aria-hidden="true">&nbsp;↗</span
                  ></a
                >
              </div>
            </article>
          {/each}
        </div>
      </div>
    </section>

    <!-- ===== CONTACT ===== -->
    <section class="contact" id="contact">
      <div class="wrap contact-grid">
        <div>
          <p class="eyebrow eyebrow--ink" use:reveal>{t.contact.label}</p>
          <h2 class="contact-title" use:reveal style="--reveal-delay: 80ms">
            <span>{t.contact.heading[0]}</span>
            <span class="contact-outline">{t.contact.heading[1]}</span>
          </h2>
          <p class="lead" use:reveal style="--reveal-delay: 160ms">
            {t.contact.body}
          </p>
        </div>

        <div class="contact-card" use:reveal style="--reveal-delay: 220ms">
          {#if formState === 'success' || formState === 'error'}
            {@const result =
              formState === 'success' ? t.contact.success : t.contact.error}
            <div
              class="form-result"
              class:is-error={formState === 'error'}
              in:fly={{ y: 24, duration: 700, easing: cubicOut }}
            >
              <svg class="result-icon" viewBox="0 0 56 56" aria-hidden="true">
                <circle cx="28" cy="28" r="26" />
                {#if formState === 'success'}
                  <path d="M17 29l7.5 7.5L40 21" />
                {:else}
                  <path d="M20 20l16 16M36 20L20 36" />
                {/if}
              </svg>
              <p class="result-heading" role="status">{result.heading}</p>
              <p class="result-body">{result.body}</p>
              <button
                class="btn btn--ink"
                type="button"
                onclick={() => (formState = 'idle')}>{result.again}</button
              >
            </div>
          {:else}
            <form
              class="contact-form"
              onsubmit={submitForm}
              in:fade={{ duration: 400 }}
            >
              <input
                type="hidden"
                name="_subject"
                value="CAY's Studio — New Inquiry"
              />
              <div class="field">
                <input
                  type="email"
                  id="email"
                  name="email"
                  placeholder=" "
                  autocomplete="email"
                  required
                />
                <label for="email">{t.contact.fields.email}</label>
              </div>
              <div class="field">
                <textarea
                  id="message"
                  name="message"
                  rows="6"
                  placeholder=" "
                  required
                ></textarea>
                <label for="message">{t.contact.fields.msg}</label>
              </div>
              <button
                type="submit"
                class="btn btn--ink btn--block"
                disabled={formState === 'submitting'}
              >
                {#if formState === 'submitting'}
                  <span class="spinner" aria-hidden="true"></span>
                  {t.contact.fields.sending}
                {:else}
                  {t.contact.fields.cta}<span class="chev" aria-hidden="true"
                    >›</span
                  >
                {/if}
              </button>
            </form>
          {/if}
        </div>
      </div>
    </section>
  </div>

  <!-- ===== FOOTER ===== -->
  <footer class="footer">
    <div class="wrap">
      <p
        class="wordmark footer-mark"
        data-text="CAY’S STUDIO"
        aria-hidden="true"
        onpointermove={followPointer}
      >
        CAY’S STUDIO
      </p>
      <div class="footer-row">
        <p class="footer-tagline">
          <span class="rec" aria-hidden="true"></span>{t.footer.tagline}
        </p>
        <p class="footer-affiliation">{t.footer.affiliation}</p>
        <p>{t.footer.copy}</p>
        <a class="footer-top" href="#top" onclick={(e) => goTo('top', e)}
          >{t.footer.top} ↑</a
        >
      </div>
    </div>
  </footer>

  <!-- ===== PROJECT VIEWER ===== -->
  <dialog
    class="case"
    aria-labelledby="case-title"
    bind:this={dialogEl}
    oncancel={onDialogCancel}
    onclose={onDialogClose}
  >
    <div class="case-sheet" bind:this={sheetEl} data-accent={current?.accent}>
      {#if current}
        {#key selected}
          <div
            class="case-inner"
            in:fly={{ y: 32, duration: 800, delay: 150, easing: cubicOut }}
          >
            <div class="case-bar">
              <p class="case-kicker">
                <span class="tag">{current.label}</span>
              </p>
              <button
                class="case-close"
                type="button"
                aria-label={t.work.close}
                onclick={closeProject}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"
                  ><path d="M6 6l12 12M18 6L6 18" /></svg
                >
              </button>
            </div>
            <header class="case-head">
              <h2 class="case-title" id="case-title">{current.title}</h2>
              <div>
                <p class="case-desc">{current.desc}</p>
                {#if current.link}
                  <a
                    class="btn-link case-link"
                    href={current.link}
                    target="_blank"
                    rel="noopener noreferrer">{current.linkLabel} ↗</a
                  >
                {/if}
              </div>
            </header>
            <div class="case-videos">
              {#each current.videos as video (video.src)}
                <div class="case-video">
                  <video
                    src={asset(video.src)}
                    poster={asset(video.poster)}
                    controls
                    playsinline
                    preload="metadata"
                    onplay={pauseOthers}
                  >
                    <track kind="captions" />
                  </video>
                </div>
              {/each}
            </div>
            {#if upNext && upNext !== current}
              <button class="case-next" type="button" onclick={nextProject}>
                <span class="case-next-label">{t.work.next}</span>
                <span class="case-next-title"
                  >{upNext.title}<span class="chev" aria-hidden="true">→</span
                  ></span
                >
              </button>
            {/if}
          </div>
        {/key}
      {/if}
    </div>
  </dialog>

  <div class="cursor" use:cursorFollower aria-hidden="true">
    <span class="cursor-badge"><span data-cursor-label></span></span>
  </div>
</div>

<style lang="scss">
  @use '$lib/styles' as *;

  // Big condensed capitals: every headline on the page
  @mixin display {
    font-family: var(--font-condensed);
    font-weight: 400;
    font-synthesis: none;
    line-height: 0.92;
    letter-spacing: 0.005em;
    text-transform: uppercase;

    // The condensed face has no Chinese, so Chinese falls back to the
    // system font: ask for its boldest weight, and more line height
    &:lang(zh) {
      font-weight: 800;
      letter-spacing: 0.02em;
    }
  }

  /* ===== PAGE BASE ===== */
  // The site is dark only. `html body` outranks the template's cream `body`
  // rule in src/app.scss, so the light background can never win, whichever
  // stylesheet happens to load first.
  :global(html) {
    color-scheme: dark;
    background: var(--color-ink);
  }

  :global(html body) {
    background: var(--color-ink);
    color: var(--color-fg);
    font-weight: 400;
  }

  :global(::selection) {
    background: var(--color-neon-pink);
    color: var(--color-ink);
  }

  // Undo two template-wide defaults from app.scss inside this page
  :global(.studio p) {
    margin-bottom: 0;
  }

  :global(.studio a:hover) {
    opacity: 1;
  }

  // Phones film in HDR. Even if an HDR clip slips in, show it at normal
  // brightness instead of glaring brighter than the rest of the page
  // (convert clips to SDR anyway: see the note in src/lib/data/studio.js).
  :global(.studio video) {
    dynamic-range-limit: standard;
  }

  .studio {
    --gutter: clamp(1.25rem, 4vw, 3rem);
    // Height of the crossed tapes under the hero
    --tapes-height: clamp(7rem, 13vw, 11rem);
    position: relative;
    overflow-x: clip;
    font-family: var(--font-sans);
    color: var(--color-fg);
  }

  .wrap {
    width: 100%;
    max-width: calc(80rem + 2 * var(--gutter));
    margin: 0 auto;
    padding: 0 var(--gutter);
  }

  /* ===== SHARED TYPE & BUTTONS ===== */
  // Section label: a small tag stuck on at a slight angle
  .eyebrow {
    display: inline-block;
    margin-bottom: 1.75rem;
    padding: 0.4em 0.7em 0.32em;
    background: var(--tag-bg, var(--color-acid));
    color: var(--tag-fg, var(--color-ink));
    font-family: var(--font-condensed);
    font-size: 1.0625rem;
    line-height: 1;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    transform: rotate(-2deg);

    &:lang(zh) {
      font-family: var(--font-sans);
      font-size: 0.9375rem;
      font-weight: 700;
      letter-spacing: 0.12em;
    }
  }

  .eyebrow--pink {
    --tag-bg: var(--color-neon-pink);
  }

  .eyebrow--cyan {
    --tag-bg: var(--color-neon-cyan);
  }

  .eyebrow--ink {
    --tag-bg: var(--color-ink);
    --tag-fg: var(--color-acid);
  }

  // Project label: the same tag, in the project's accent colour
  .tag {
    display: inline-block;
    padding: 0.42em 0.65em 0.34em;
    background: var(--accent, var(--color-acid));
    color: var(--color-ink);
    font-family: var(--font-condensed);
    font-size: 0.9375rem;
    line-height: 1.1;
    letter-spacing: 0.05em;
    text-transform: uppercase;

    &:lang(zh) {
      font-family: var(--font-sans);
      font-size: 0.8125rem;
      font-weight: 700;
      letter-spacing: 0.08em;
    }
  }

  .h-section {
    @include display;
    max-width: 15em;
    font-size: clamp(3rem, 8.4vw, 8rem);
    text-wrap: balance;
  }

  .lead {
    max-width: 36rem;
    margin-top: 1.5rem;
    font-size: clamp(1.125rem, 1.5vw, 1.375rem);
    font-weight: 500;
    line-height: 1.45;
    color: var(--color-fg-muted);
    text-wrap: pretty;
  }

  .section-head {
    margin-bottom: clamp(3rem, 8vh, 5rem);
  }

  // CAY’S STUDIO in faint glass letters. A neon copy of the text (::after)
  // shows only through a soft circle of light at --mx / --my, --spot wide.
  .wordmark {
    position: relative;
    display: block;
    font-family: var(--font-condensed);
    font-weight: 400;
    line-height: 0.9;
    letter-spacing: 0.01em;
    text-transform: uppercase;
    white-space: nowrap;
    color: transparent;
    background: linear-gradient(
      180deg,
      rgba(255, 255, 255, var(--glass-top, 0.1)),
      rgba(255, 255, 255, var(--glass-bottom, 0.02)) 85%
    );
    -webkit-background-clip: text;
    background-clip: text;
    user-select: none;

    &::after {
      content: attr(data-text);
      position: absolute;
      inset: 0;
      background: var(--gradient-neon);
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-mask-image: radial-gradient(
        var(--spot, 16rem) circle at var(--mx, 50%) var(--my, 50%),
        #000,
        transparent
      );
      mask-image: radial-gradient(
        var(--spot, 16rem) circle at var(--mx, 50%) var(--my, 50%),
        #000,
        transparent
      );
    }
  }

  .rec {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--color-neon-pink);
    box-shadow: 0 0 0.6rem var(--color-neon-pink);
    animation: rec 2.4s ease-in-out infinite;
  }

  @keyframes rec {
    50% {
      opacity: 0.3;
    }
  }

  // Square, loud buttons. On hover they hop up and left onto a hard shadow.
  .btn {
    --shadow: var(--color-neon-pink);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 3.25rem;
    padding: 0.1em 1.6rem 0;
    border: 2px solid transparent;
    font-family: var(--font-condensed);
    font-size: 1.1875rem;
    line-height: 1;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
    cursor: pointer;
    transition:
      transform 0.25s var(--ease-out),
      box-shadow 0.25s var(--ease-out),
      background-color 0.25s ease,
      color 0.25s ease;

    &:hover {
      transform: translate3d(-4px, -4px, 0);
      box-shadow: 4px 4px 0 var(--shadow);
    }

    &:active {
      transform: none;
      box-shadow: none;
    }

    &:focus-visible {
      outline: 2px solid var(--color-neon-cyan);
      outline-offset: 3px;
    }

    &:hover .chev {
      transform: translateX(0.25rem);
    }

    &:disabled {
      opacity: 0.75;
      cursor: wait;
    }

    &:lang(zh) {
      padding-top: 0;
      font-family: var(--font-sans);
      font-size: 1rem;
      font-weight: 700;
      letter-spacing: 0.06em;
    }
  }

  .btn--acid {
    background: var(--color-acid);
    color: var(--color-ink);
  }

  .btn--light {
    --shadow: var(--accent, var(--color-acid));
    background: var(--color-fg);
    color: var(--color-ink);
  }

  .btn--outline {
    --shadow: var(--color-acid);
    border-color: var(--color-fg);
    // A dark fill keeps the label clean over captions in the video
    background: rgba(11, 11, 16, 0.55);
    color: var(--color-fg);

    &:hover {
      background: var(--color-fg);
      color: var(--color-ink);
    }
  }

  .btn--ink {
    background: var(--color-ink);
    color: var(--color-acid);
  }

  .btn--block {
    width: 100%;
  }

  .btn-link {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.875rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-neon-cyan);
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.3em;

    &:hover {
      color: var(--color-acid);
    }
  }

  .chev {
    display: inline-block;
    transition: transform 0.3s var(--ease-out);
  }

  /* ===== NAV ===== */
  .nav {
    position: fixed;
    inset: 0 0 auto;
    z-index: 100;
    height: var(--nav-height);
    border-bottom: 1px solid transparent;
    transition:
      background-color 0.3s ease,
      border-color 0.3s ease;
    animation: nav-in 0.8s var(--ease-out) 0.1s both;

    // Over the hero video, a soft shade keeps the links readable
    &::before {
      content: '';
      position: absolute;
      inset: 0 0 -2.5rem;
      z-index: -1;
      background: linear-gradient(180deg, rgba(11, 11, 16, 0.6), transparent);
      pointer-events: none;
      transition: opacity 0.3s ease;
    }

    &.is-scrolled {
      background: var(--color-ink);
      border-bottom-color: var(--color-ink-line);

      &::before {
        opacity: 0;
      }
    }
  }

  @keyframes nav-in {
    from {
      opacity: 0;
      transform: translate3d(0, -100%, 0);
    }
  }

  .nav-inner {
    height: 100%;
    max-width: calc(80rem + 2 * var(--gutter));
    margin: 0 auto;
    padding: 0 var(--gutter);
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 1rem;

    // The links are hidden on phones, so only two columns remain
    @include mobile {
      grid-template-columns: 1fr auto;
    }
  }

  .nav-logo {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    padding-top: 0.1em;
    font-family: var(--font-condensed);
    font-size: 1.5rem;
    line-height: 1;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .nav-links {
    position: relative;
    display: flex;
    gap: clamp(1.25rem, 2.4vw, 2.25rem);

    a {
      position: relative;
      z-index: 1;
      padding: 0.5rem 0;
      font-size: 0.8125rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--color-fg);
      transition: color 0.2s ease;

      &:hover,
      &.is-active {
        color: var(--color-acid);
      }
    }

    @include mobile {
      display: none;
    }
  }

  // Bar that slides under the active link
  .nav-indicator {
    position: absolute;
    bottom: 0.1rem;
    left: 0;
    height: 2px;
    background: var(--color-acid);
    opacity: 0;
    transition:
      transform 0.5s var(--ease-out),
      width 0.5s var(--ease-out),
      opacity 0.3s ease;

    &.is-on {
      opacity: 1;
    }
  }

  .nav-actions {
    justify-self: end;
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .lang {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: 2.25rem;
    border: 1.5px solid var(--color-fg);
    color: var(--color-fg);
    font-size: 0.75rem;
    font-weight: 700;
  }

  .lang-option {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    min-width: 2.25rem;
    transition: color 0.3s ease;

    &.is-on {
      color: var(--color-ink);
    }
  }

  .lang-thumb {
    position: absolute;
    inset: 0 auto 0 0;
    width: 50%;
    background: var(--color-fg);
    transition: transform 0.35s var(--ease-out);

    &.is-zh {
      transform: translateX(100%);
    }
  }

  .nav-cta {
    display: inline-flex;
    align-items: center;
    height: 2.25rem;
    padding: 0.1em 1rem 0;
    background: var(--color-acid);
    color: var(--color-ink);
    font-family: var(--font-condensed);
    font-size: 1.0625rem;
    line-height: 1;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
    transition:
      transform 0.25s var(--ease-out),
      box-shadow 0.25s var(--ease-out);

    &:hover {
      transform: translate3d(-3px, -3px, 0);
      box-shadow: 3px 3px 0 var(--color-neon-pink);
    }

    &:lang(zh) {
      padding-top: 0;
      font-family: var(--font-sans);
      font-size: 0.875rem;
      font-weight: 700;
    }

    @include mobile {
      display: none;
    }
  }

  .nav-burger {
    display: none;
    position: relative;
    width: 2.25rem;
    height: 2.25rem;
    border: 1.5px solid var(--color-fg);

    span {
      position: absolute;
      left: 0.55rem;
      right: 0.55rem;
      height: 2px;
      background: var(--color-fg);
      transition: transform 0.4s var(--ease-out);

      &:first-child {
        top: calc(50% - 4px);
      }

      &:last-child {
        top: calc(50% + 2px);
      }
    }

    &.is-open span:first-child {
      transform: translateY(3px) rotate(45deg);
    }

    &.is-open span:last-child {
      transform: translateY(-3px) rotate(-45deg);
    }

    @include mobile {
      display: block;
    }
  }

  .nav-progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: -1px;
    height: 3px;
    background: var(--gradient-neon);
    transform: scaleX(0);
    transform-origin: 0 50%;
    will-change: transform;
  }

  // Phone menu: a full screen of yellow with huge links
  .menu {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: flex;
    flex-direction: column;
    padding: calc(var(--nav-height) + 2rem) var(--gutter) 2rem;
    background: var(--color-acid);
    color: var(--color-ink);
  }

  .menu-links {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;

    a {
      @include display;
      font-size: clamp(3.5rem, 18vw, 6rem);
      line-height: 0.95;
    }
  }

  .menu-foot {
    margin-top: auto;
    font-size: 0.875rem;
    font-weight: 600;
  }

  /* ===== HERO ===== */
  // The reel fills the screen; the headline sits on top in huge yellow type.
  .hero {
    position: relative;
    isolation: isolate;
    display: grid;
    place-items: center;
    // Short enough that the tapes below are fully on the first screen
    height: calc(100svh - var(--tapes-height) * 0.5);
    min-height: 34rem;
    overflow: hidden;
    background: var(--color-ink);
  }

  // Leaving the hero pushes the video in a little (--p: 0 → 1)
  .hero-media {
    position: absolute;
    inset: 0;
    z-index: -2;
    overflow: hidden;
    transform: scale(calc(1 + var(--p, 0) * 0.12));
    will-change: transform;
  }

  // The reel is a wall of four vertical videos. Where the screen is
  // narrower than the reel, it pans slowly from side to side.
  .hero-video {
    position: absolute;
    top: 0;
    left: 0;
    width: auto;
    min-width: 100%;
    height: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    animation: pan 28s ease-in-out infinite alternate;
  }

  @keyframes pan {
    to {
      transform: translate3d(calc(100vw - 100%), 0, 0);
    }
  }

  .hero-shade {
    position: absolute;
    inset: 0;
    z-index: -1;
    // Darkest in the middle, where the headline sits over the
    // videos' own captions; the edges stay bright
    background:
      radial-gradient(
        ellipse 60% 55% at 50% 62%,
        rgba(11, 11, 16, 0.78),
        rgba(11, 11, 16, 0.3) 60%,
        rgba(11, 11, 16, 0) 100%
      ),
      linear-gradient(
        180deg,
        rgba(11, 11, 16, 0.5),
        rgba(11, 11, 16, 0.12) 28%,
        rgba(11, 11, 16, 0.25) 62%,
        rgba(11, 11, 16, 0.85)
      ),
      rgba(11, 11, 16, 0.2);
    pointer-events: none;
  }

  .hero-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--nav-height) var(--gutter) clamp(3rem, 8vh, 5rem);
    text-align: center;
    opacity: calc(1 - var(--p, 0) * 1.8);
    transform: translate3d(0, calc(var(--p, 0) * -14vh), 0);
    will-change: transform, opacity;
  }

  // One line across the screen ("CAY'S STUDIO" is about 5em wide in
  // Anton); on phones the two words stack and grow
  .hero-title {
    @include display;
    font-size: min(calc((100vw - 2 * var(--gutter)) / 5.2), 28vh, 16rem);
    line-height: 0.86;
    color: var(--color-acid);
    text-shadow: 0 0.04em 0.3em rgba(0, 0, 0, 0.25);

    @include mobile {
      font-size: calc((100vw - 2 * var(--gutter)) / 2.7);
    }
  }

  // Each word jumps up out of its own mask on load
  .hero-line {
    display: inline-block;
    overflow: hidden;
    padding: 0.06em 0.05em 0.02em;
    margin: -0.06em -0.05em -0.02em;

    @include mobile {
      display: block;
    }

    > span {
      display: inline-block;
      animation: rise 0.9s cubic-bezier(0.34, 1.36, 0.64, 1) both;
      animation-delay: calc(0.15s + var(--i) * 0.12s);
    }
  }

  @keyframes rise {
    from {
      transform: translate3d(0, 105%, 0) rotate(5deg);
    }
  }

  .hero-tagline {
    max-width: 26em;
    margin-top: clamp(1rem, 2.6vh, 1.75rem);
    font-size: clamp(1.35rem, 2.4vw, 2.25rem);
    font-weight: 700;
    line-height: 1.2;
    text-wrap: balance;
    text-shadow: 0 1px 1rem rgba(0, 0, 0, 0.4);
  }

  .hero-ctas {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 1rem;
    margin-top: clamp(1.5rem, 3.5vh, 2.25rem);
  }

  .intro {
    animation: fade-up 0.9s var(--ease-out) both;
    animation-delay: calc(0.2s + var(--i, 0) * 0.1s);
  }

  @keyframes fade-up {
    from {
      opacity: 0;
      transform: translate3d(0, 1.25rem, 0);
    }
  }

  // The corner sticker sits above where the tapes cross the hero's edge
  .hero-badge {
    position: absolute;
    right: var(--gutter);
    bottom: clamp(6rem, 15vh, 9rem);
    display: grid;
    place-items: center;
    width: clamp(6.5rem, 10vw, 9.5rem);
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--color-neon-pink);
    animation: badge-in 0.9s cubic-bezier(0.34, 1.36, 0.64, 1) 0.8s both;

    // Lower down on phones, clear of the buttons
    @include mobile {
      bottom: calc(var(--tapes-height) * 0.5 + 1.25rem);
    }
  }

  @keyframes badge-in {
    from {
      opacity: 0;
      transform: scale(0.3) rotate(-120deg);
    }
  }

  .badge-ring {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    animation: spin 16s linear infinite;
  }

  .badge-text {
    fill: var(--color-ink);
    font-family: var(--font-condensed);
    font-size: 21px;
    letter-spacing: 0.04em;

    // Latin stays in Anton; the Chinese falls through to PingFang.
    // Small enough that both fit round the ring without squeezing.
    &:lang(zh) {
      font-size: 18px;
      font-weight: 600;
      font-synthesis: none;
    }
  }

  .badge-play {
    width: 30%;
    height: 30%;
    margin-left: 4%;
    fill: var(--color-ink);
  }

  .hero-pause {
    position: absolute;
    left: var(--gutter);
    bottom: clamp(6rem, 15vh, 9rem);
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    border: 1.5px solid var(--color-fg);
    background: rgba(11, 11, 16, 0.4);
    color: var(--color-fg);
    transition:
      background-color 0.2s ease,
      color 0.2s ease;

    &:hover {
      background: var(--color-fg);
      color: var(--color-ink);
    }

    &:focus-visible {
      outline: 2px solid var(--color-neon-cyan);
      outline-offset: 3px;
    }

    svg {
      width: 1rem;
      height: 1rem;
      fill: currentColor;
    }
  }

  /* ===== TAPES ===== */
  // Two strips of moving type, crossed like tape over the hero's lower edge
  .tapes {
    position: relative;
    z-index: 3;
    height: var(--tapes-height);
    margin-top: calc(var(--tapes-height) * -0.5);
    pointer-events: none;
  }

  .tape {
    position: absolute;
    top: 50%;
    left: -10vw;
    width: 120vw;
    overflow: hidden;
    padding: 0.5em 0 0.4em;
    font-family: var(--font-condensed);
    font-size: clamp(1.75rem, 3.6vw, 3.25rem);
    line-height: 1;
    text-transform: uppercase;
    color: var(--color-ink);
    box-shadow: 0 0.75rem 2rem -0.75rem rgba(0, 0, 0, 0.6);

    &:lang(zh) {
      font-family: var(--font-sans);
      font-weight: 900;
    }
  }

  .tape--pink {
    background: var(--color-neon-pink);
    transform: translateY(-50%) rotate(2.5deg);
  }

  .tape--acid {
    background: var(--color-acid);
    transform: translateY(-50%) rotate(-2.5deg);
  }

  .tape-track {
    display: flex;
    align-items: center;
    width: max-content;
    will-change: transform;
  }

  .tape-item {
    padding: 0 0.55em;
    white-space: nowrap;
  }

  .tape-star {
    font-size: 0.6em;
  }

  /* ===== ABOUT ===== */
  .about {
    position: relative;
    padding: clamp(6rem, 16vh, 10rem) 0 clamp(4rem, 10vh, 7rem);
  }

  .manifesto {
    @include display;
    max-width: 17em;
    font-size: clamp(2.6rem, 6.4vw, 6.25rem);
    line-height: 0.96;

    &:lang(zh) {
      max-width: 14em;
      line-height: 1.2;
    }
  }

  // Words light up one after another as the paragraph scrolls up.
  // Without JavaScript --p is missing, and the fallback of 1 shows them all.
  .word {
    opacity: clamp(0.16, calc(var(--p, 1) * var(--n) * 1.2 - var(--i)), 1);

    &.hl {
      color: var(--color-acid);
    }
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(1.5rem, 3vw, 3rem);
    margin-top: clamp(4rem, 10vh, 7rem);

    @include mobile {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  // Each number in its own neon colour
  .stat {
    --stat: var(--color-acid);

    &:nth-child(2) {
      --stat: var(--color-neon-pink);
    }

    &:nth-child(3) {
      --stat: var(--color-neon-cyan);
    }
  }

  .stat-value {
    padding-bottom: 0.25em;
    border-bottom: 1px solid var(--color-ink-line);
    font-family: var(--font-condensed);
    font-size: clamp(4.5rem, 10vw, 9rem);
    line-height: 0.9;
    font-variant-numeric: tabular-nums;
    color: var(--stat);
  }

  .stat-label {
    margin-top: 0.9rem;
    font-size: 1rem;
    font-weight: 600;
  }

  /* ===== FILM STRIP ===== */
  .reel {
    display: grid;
    gap: clamp(0.75rem, 1.5vw, 1.25rem);
    padding: clamp(1rem, 4vh, 3rem) 0 clamp(4rem, 10vh, 7rem);
  }

  .reel-row {
    overflow: hidden;
    -webkit-mask-image: linear-gradient(
      90deg,
      transparent,
      #000 10%,
      #000 90%,
      transparent
    );
    mask-image: linear-gradient(
      90deg,
      transparent,
      #000 10%,
      #000 90%,
      transparent
    );
  }

  .reel-track {
    display: flex;
    gap: clamp(0.75rem, 1.5vw, 1.25rem);
    width: max-content;
    will-change: transform;
  }

  .reel-tile {
    position: relative;
    flex: none;
    width: clamp(7.5rem, 12vw, 11.5rem);
    aspect-ratio: 9 / 16;
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: var(--color-ink-raised);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    }
  }

  /* ===== WORK ===== */
  .work {
    position: relative;
    padding: clamp(5rem, 12vh, 8rem) 0;
  }

  [data-accent='cyan'] {
    --accent: var(--color-neon-cyan);
    --accent-glow: rgba(0, 229, 255, 0.2);
  }

  [data-accent='pink'] {
    --accent: var(--color-neon-pink);
    --accent-glow: rgba(255, 46, 136, 0.22);
  }

  [data-accent='acid'] {
    --accent: var(--color-acid);
    --accent-glow: rgba(228, 255, 26, 0.14);
  }

  // The space between cards is a flex gap, not a margin: a sticky element's
  // margin counts against how long it can stay stuck, so margins would make
  // the earlier cards slide away before the last one lands.
  .chapters {
    display: flex;
    flex-direction: column;
    gap: 14vh;
  }

  // Cards stick under the nav one after another; each sits a little lower
  // than the last so the stack's edges stay visible.
  .chapter {
    --top: calc(var(--nav-height) + 1rem + var(--i) * 0.875rem);
    position: sticky;
    top: var(--top);
    height: min(calc(100svh - var(--top) - 1.25rem), 54rem);
  }

  .chapter-card {
    position: relative;
    height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    gap: clamp(1.5rem, 4vw, 4rem);
    padding: clamp(1.5rem, 3.6vw, 3.25rem);
    overflow: hidden;
    isolation: isolate;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-ink-hairline);
    // A thick strip of the project's colour on top, so the stacked cards
    // show a band of yellow, pink and cyan edges
    border-top: 6px solid var(--accent);
    background:
      radial-gradient(60% 70% at 100% 100%, var(--accent-glow), transparent),
      var(--color-ink-raised);
    box-shadow: 0 -1.5rem 4rem -2rem rgba(0, 0, 0, 0.7);
    // --q (0 → 1) is how far the next card has slid over this one
    transform: scale(calc(1 - var(--q, 0) * 0.06));
    transform-origin: 50% 0;
    will-change: transform;

    &.is-row {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: clamp(1.25rem, 3vh, 2rem);
    }
  }

  .chapter-shade {
    position: absolute;
    inset: 0;
    z-index: 3;
    background: var(--color-ink);
    opacity: calc(var(--q, 0) * 0.65);
    pointer-events: none;
    will-change: opacity;
  }

  .chapter-info {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1.5rem;
    min-height: 0;
  }

  .is-row .chapter-info {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: end;
    gap: clamp(1.25rem, 4vw, 4rem);
  }

  .chapter-kicker,
  .case-kicker {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.9rem;
  }

  .chapter-index {
    padding-top: 0.1em;
    font-family: var(--font-condensed);
    font-size: 1.25rem;
    line-height: 1;
    letter-spacing: 0.04em;
    color: var(--accent);
  }

  .chapter-title {
    @include display;
    margin-top: 1.25rem;
    font-size: clamp(2.75rem, 5.4vw, 5.5rem);
    text-wrap: balance;

    &:lang(zh) {
      line-height: 1.1;
    }
  }

  .chapter-desc {
    max-width: 34rem;
    font-size: clamp(0.9375rem, 1.05vw, 1.0625rem);
    line-height: 1.6;
    color: var(--color-fg-muted);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    overflow: hidden;
  }

  .chapter-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
    margin-top: 1.5rem;
  }

  .chapter-count {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-fg-subtle);
  }

  .chapter-media {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: clamp(0.75rem, 1.4vw, 1.25rem);
    height: 100%;
    min-height: 0;
  }

  .is-row .chapter-media {
    justify-content: space-between;
    align-items: flex-start;
  }

  .clip {
    position: relative;
    flex: 0 1 auto;
    height: 88%;
    min-width: 0;
    aspect-ratio: 9 / 16;
    overflow: hidden;
    isolation: isolate;
    border-radius: var(--radius-sm);
    background: var(--color-ink);
    color: inherit;
    cursor: pointer;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
    // Every second clip sits a little lower, for rhythm
    transform: translate3d(0, calc(var(--offset) * 6%), 0);
    transition:
      transform 0.3s var(--ease-out),
      box-shadow 0.3s var(--ease-out);

    video {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 1.2s var(--ease-out);
    }

    &:hover {
      transform: translate3d(-6px, calc(var(--offset) * 6% - 6px), 0);
      box-shadow: 8px 8px 0 var(--accent);

      video {
        transform: scale(1.05);
      }
    }

    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 4px;
    }

    // The cursor badge replaces the arrow over clips (mouse only)
    @media (hover: hover) and (pointer: fine) {
      cursor: none;
    }
  }

  .is-row .clip {
    height: 94%;
    transform: translate3d(0, calc(var(--offset) * 6%), 0);
  }

  .clip-play {
    position: absolute;
    left: 0.75rem;
    bottom: 0.75rem;
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    background: var(--accent);

    svg {
      width: 0.9rem;
      height: 0.9rem;
      margin-left: 2px;
      fill: var(--color-ink);
    }
  }

  @include mobile {
    .chapters {
      gap: 10vh;
    }

    .chapter {
      --top: calc(var(--nav-height) + 0.75rem + var(--i) * 0.5rem);
      height: calc(100svh - var(--top) - 0.75rem);
    }

    .chapter-card,
    .chapter-card.is-row {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: 1.25rem;
      padding: 1.25rem;
    }

    .chapter-info,
    .is-row .chapter-info {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      justify-content: flex-start;
      gap: 0.875rem;
    }

    .chapter-title {
      margin-top: 0.75rem;
      font-size: 2.6rem;
    }

    .chapter-desc {
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }

    .chapter-actions {
      margin-top: 1rem;
    }

    // Clips become a swipeable row
    .chapter-media,
    .is-row .chapter-media {
      justify-content: flex-start;
      align-items: stretch;
      margin: 0 -1.25rem;
      padding: 0 1.25rem;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scroll-padding: 0 1.25rem;
      scrollbar-width: none;
    }

    .clip,
    .is-row .clip {
      flex: none;
      height: 100%;
      transform: none;
      scroll-snap-align: start;
    }
  }

  // Very short screens (phones held sideways): no stacking
  @media (max-height: 34rem) {
    .chapters {
      gap: 1.5rem;
    }

    .chapter {
      position: relative;
      top: auto;
      height: auto;
    }

    .chapter-card {
      height: auto;
      transform: none;
    }

    .chapter-media {
      height: 22rem;
    }

    .chapter-shade {
      display: none;
    }
  }

  // "Want to see work in your category?": a block of pink
  .work-more {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem 3rem;
    margin-top: clamp(4rem, 12vh, 7rem);
    padding: clamp(1.75rem, 3.5vw, 3rem);
    border-radius: var(--radius-lg);
    background: var(--color-neon-pink);
    color: var(--color-ink);

    p {
      max-width: 38rem;
      font-size: clamp(1.25rem, 2vw, 1.75rem);
      font-weight: 700;
      line-height: 1.3;
      letter-spacing: -0.01em;
    }

    .btn {
      --shadow: var(--color-fg);
    }

    @include mobile {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  /* ===== SERVICES ===== */
  .services {
    position: relative;
    isolation: isolate;
    padding: clamp(6rem, 14vh, 10rem) 0;
  }

  .service-list {
    --row-pad: clamp(0.75rem, 1.5vw, 1.25rem);
    position: relative;
    z-index: 1;
    margin: 0 calc(-1 * var(--row-pad));
    list-style: none;
    border-top: 1px solid var(--color-ink-line);
  }

  .service {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: baseline;
    gap: clamp(1rem, 3vw, 2.5rem);
    padding: clamp(1rem, 2.6vh, 1.75rem) var(--row-pad);
    border-bottom: 1px solid var(--color-ink-line);
    transition: color 0.25s ease;

    // A block of yellow rises behind the hovered row
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background: var(--color-acid);
      transform: scaleY(0);
      transform-origin: 50% 100%;
      transition: transform 0.35s var(--ease-out);
    }

    &.is-hover {
      color: var(--color-ink);

      &::before {
        transform: scaleY(1);
      }
    }
  }

  .service-index {
    min-width: 2ch;
    font-family: var(--font-condensed);
    font-size: 1.25rem;
    color: var(--color-neon-cyan);
    transition: color 0.25s ease;

    .is-hover & {
      color: var(--color-ink);
    }
  }

  .service-name {
    @include display;
    font-size: clamp(2.4rem, 7vw, 6.5rem);
    line-height: 0.95;
    transition: transform 0.5s var(--ease-out);

    .is-hover & {
      transform: translate3d(0.75rem, 0, 0);
    }
  }

  /* ===== TEAM ===== */
  .team {
    padding: clamp(6rem, 14vh, 10rem) 0;
  }

  .team-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(2rem, 4vw, 3.5rem) clamp(1rem, 2vw, 1.75rem);

    @include mobile {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 2rem 0.875rem;
    }
  }

  // Each portrait gets a neon shadow in turn: yellow, pink, cyan
  .member {
    --member: var(--color-acid);

    &:nth-child(3n + 2) {
      --member: var(--color-neon-pink);
    }

    &:nth-child(3n) {
      --member: var(--color-neon-cyan);
    }
  }

  .member-photo {
    position: relative;
    aspect-ratio: 3 / 4;
    overflow: hidden;
    isolation: isolate;
    border-radius: var(--radius-sm);
    background: var(--color-ink-raised);
    transition:
      transform 0.3s var(--ease-out),
      box-shadow 0.3s var(--ease-out);

    // Black and white until hovered; --zoom is each photo's tuned crop
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transform: scale(var(--zoom, 1));
      filter: grayscale(1) contrast(1.05) brightness(0.92);
      transition:
        filter 0.6s var(--ease-out),
        transform 1.2s var(--ease-out);
    }
  }

  .member:hover .member-photo {
    transform: translate3d(-6px, -6px, 0);
    box-shadow: 6px 6px 0 var(--member);

    img {
      filter: none;
      transform: scale(calc(var(--zoom, 1) * 1.04));
    }
  }

  // Touch screens have no hover: bloom into color as each card arrives
  @media (hover: none) {
    .member:global(.is-in) .member-photo img {
      filter: none;
      transition-delay: 0.5s;
    }
  }

  .member-meta {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    padding-top: 1.125rem;

    @include mobile {
      flex-direction: column;
    }
  }

  .member-name {
    @include display;
    font-size: clamp(1.5rem, 2.2vw, 2.125rem);
    line-height: 1;

    &:lang(zh) {
      line-height: 1.1;
    }
  }

  .member-role {
    margin-top: 0.4rem;
    font-size: 0.9375rem;
    line-height: 1.4;
    color: var(--color-fg-muted);
  }

  .member-link {
    flex: none;
    display: inline-flex;
    align-items: center;
    padding: 0.5rem 0.75rem;
    border: 1.5px solid var(--color-fg);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
    transition:
      background-color 0.2s ease,
      color 0.2s ease,
      border-color 0.2s ease;

    &:hover {
      background: var(--member);
      border-color: var(--member);
      color: var(--color-ink);
    }
  }

  /* ===== CONTACT ===== */
  // The closing call: one big block of yellow
  .contact {
    position: relative;
    padding: clamp(6rem, 14vh, 9rem) 0;
    background: var(--color-acid);
    color: var(--color-ink);

    .lead {
      color: rgba(11, 11, 16, 0.75);
    }
  }

  .contact-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    align-items: center;
    gap: clamp(2.5rem, 6vw, 6rem);

    @include mobile {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .contact-title {
    @include display;
    font-size: clamp(3.5rem, 9vw, 8.5rem);
    line-height: 0.9;

    &:lang(zh) {
      line-height: 1.12;
    }

    span {
      display: block;
    }
  }

  // Second line in outline letters
  .contact-outline {
    color: transparent;
    -webkit-text-stroke: clamp(1.5px, 0.18vw, 3px) var(--color-ink);
  }

  .contact-card {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 22rem;
  }

  .contact-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  // Floating labels: the label shrinks into the top of its field on focus
  // or once the field has a value (placeholder=" " makes that detectable).
  .field {
    position: relative;

    input,
    textarea {
      display: block;
      width: 100%;
      padding: 1.55rem 1rem 0.6rem;
      border: 2px solid var(--color-ink);
      border-radius: 0;
      background: transparent;
      color: var(--color-ink);
      font: inherit;
      font-size: 1rem;
      font-weight: 500;
      line-height: 1.5;
      resize: none;
      -webkit-appearance: none;
      appearance: none;
      transition:
        background-color 0.2s ease,
        box-shadow 0.2s ease,
        transform 0.2s ease;

      &:focus {
        outline: none;
        background: rgba(255, 255, 255, 0.35);
        box-shadow: 4px 4px 0 var(--color-ink);
        transform: translate3d(-2px, -2px, 0);
      }

      &:-webkit-autofill {
        -webkit-text-fill-color: var(--color-ink);
        box-shadow: 0 0 0 100px var(--color-acid) inset;
      }
    }

    textarea {
      min-height: 10rem;
    }

    label {
      position: absolute;
      left: 1.125rem;
      top: 1.1rem;
      font-size: 1rem;
      font-weight: 600;
      color: rgba(11, 11, 16, 0.6);
      pointer-events: none;
      transform-origin: 0 0;
      transition:
        transform 0.3s var(--ease-out),
        color 0.2s ease;
    }

    input:focus + label,
    input:not(:placeholder-shown) + label,
    textarea:focus + label,
    textarea:not(:placeholder-shown) + label {
      transform: translate3d(0, -0.6rem, 0) scale(0.75);
    }

    input:focus + label,
    textarea:focus + label {
      color: var(--color-ink);
    }
  }

  .spinner {
    width: 1rem;
    height: 1rem;
    border-radius: 50%;
    border: 2px solid currentColor;
    border-right-color: transparent;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .form-result {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
  }

  .result-icon {
    width: 3.5rem;
    height: 3.5rem;
    fill: none;
    stroke: var(--color-ink);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;

    // The circle and mark draw themselves in
    circle {
      opacity: 0.5;
      stroke-dasharray: 164;
      stroke-dashoffset: 164;
      animation: draw 1s var(--ease-out) forwards;
    }

    path {
      stroke-dasharray: 48;
      stroke-dashoffset: 48;
      animation: draw 0.6s var(--ease-out) 0.5s forwards;
    }
  }

  .is-error .result-icon {
    stroke: var(--color-neon-pink);
  }

  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }

  .result-heading {
    @include display;
    font-size: clamp(2.5rem, 4.5vw, 3.75rem);
  }

  .result-body {
    margin-bottom: 0.75rem;
    font-size: 1.0625rem;
    font-weight: 500;
    line-height: 1.6;
    color: rgba(11, 11, 16, 0.75);
  }

  /* ===== FOOTER ===== */
  .footer {
    padding: clamp(3.5rem, 9vh, 5.5rem) 0 2rem;
  }

  // The footer wordmark only lights up under the pointer
  // Sized so "CAY'S STUDIO" spans the container (Anton is about 5em wide)
  .footer-mark {
    font-size: min(calc((100vw - 2 * var(--gutter)) / 5.1), 15.6rem);
    text-align: center;

    &::after {
      opacity: 0;
      transition: opacity 0.6s ease;
    }

    &:hover::after {
      opacity: 1;
    }

    // No pointer to follow on touch screens: show the full gradient
    @media (hover: none) {
      &::after {
        opacity: 0.85;
        -webkit-mask-image: none;
        mask-image: none;
      }
    }
  }

  .footer-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 2rem;
    margin-top: clamp(2rem, 5vh, 3rem);
    padding-top: 1.5rem;
    border-top: 1px solid var(--color-ink-line);
    font-size: 0.8125rem;
    color: var(--color-fg-subtle);
  }

  .footer-tagline {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-fg);
  }

  .footer-affiliation {
    max-width: 34rem;
  }

  .footer-top {
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-fg);
    transition: color 0.2s ease;

    &:hover {
      color: var(--color-acid);
    }
  }

  /* ===== PROJECT VIEWER ===== */
  .case {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: transparent;
    color: var(--color-fg);

    &::backdrop {
      background: rgba(11, 11, 16, 0.72);
      animation: backdrop-in 0.6s ease both;
    }
  }

  @keyframes backdrop-in {
    from {
      opacity: 0;
    }
  }

  // The accent glow sits on the scrolling sheet itself, so it spans the full
  // width and stays put while the content scrolls.
  .case-sheet {
    position: absolute;
    inset: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
    background:
      radial-gradient(45% 40% at 82% 8%, var(--accent-glow), transparent 70%)
        no-repeat border-box,
      var(--color-ink);
  }

  .case-inner {
    position: relative;
    max-width: calc(80rem + 2 * var(--gutter));
    min-height: 100%;
    margin: 0 auto;
    padding: 0 var(--gutter) clamp(3rem, 8vh, 5rem);
  }

  .case-bar {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin: 0 calc(-1 * var(--gutter));
    padding: 1rem var(--gutter);

    // The fade behind the bar spans the whole sheet, not just the content
    &::before {
      content: '';
      position: absolute;
      inset: 0 auto 0 50%;
      z-index: -1;
      width: 100vw;
      transform: translateX(-50%);
      background: linear-gradient(
        180deg,
        rgba(11, 11, 16, 0.92),
        rgba(11, 11, 16, 0)
      );
      pointer-events: none;
    }
  }

  .case-close {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    border: 1.5px solid var(--color-fg);
    color: var(--color-fg);
    transition:
      background-color 0.2s ease,
      border-color 0.2s ease,
      color 0.2s ease,
      transform 0.4s var(--ease-out);

    svg {
      width: 1.1rem;
      height: 1.1rem;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
    }

    &:hover {
      background: var(--color-acid);
      border-color: var(--color-acid);
      color: var(--color-ink);
      transform: rotate(90deg);
    }
  }

  // Title on the left, story on the right, so the videos fit on the first
  // screen; stacked on phones.
  .case-head {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    align-items: end;
    gap: 1.25rem clamp(2rem, 5vw, 5rem);
    margin-top: clamp(0.25rem, 2vh, 1.5rem);

    @include mobile {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .case-title {
    @include display;
    font-size: clamp(2.75rem, 6vw, 6rem);
    text-wrap: balance;

    &:lang(zh) {
      line-height: 1.1;
    }
  }

  .case-desc {
    max-width: 40rem;
    font-size: clamp(0.9375rem, 1.1vw, 1.0625rem);
    line-height: 1.65;
    color: var(--color-fg-muted);
  }

  .case-link {
    margin-top: 1rem;
  }

  .case-videos {
    display: flex;
    gap: clamp(0.75rem, 1.5vw, 1.25rem);
    margin: clamp(1.5rem, 4vh, 2.5rem) calc(-1 * var(--gutter)) 0;
    padding: 0 var(--gutter) 0.75rem;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-padding: 0 var(--gutter);
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
  }

  .case-video {
    flex: none;
    // Tall enough to watch, short enough to fit under the header
    height: clamp(22rem, calc(100svh - 19rem), 46rem);
    aspect-ratio: 9 / 16;
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: #000;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
    scroll-snap-align: start;

    // Center the row when it is narrower than the screen
    &:first-child {
      margin-left: auto;
    }

    &:last-child {
      margin-right: auto;
    }

    video {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    @include mobile {
      width: 80vw;
      height: auto;
    }
  }

  .case-next {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
    width: 100%;
    margin-top: clamp(3rem, 8vh, 5rem);
    padding-top: 2rem;
    border-top: 1px solid var(--color-ink-hairline);
    color: var(--color-fg);
    text-align: left;

    .chev {
      margin-left: 0.4em;
    }

    &:hover .chev {
      transform: translateX(0.5rem);
    }
  }

  .case-next-label {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-fg-subtle);
  }

  .case-next-title {
    @include display;
    font-size: clamp(2.25rem, 5vw, 4.5rem);
    transition: color 0.2s ease;

    .case-next:hover & {
      color: var(--accent);
    }
  }

  /* ===== CURSOR BADGE ===== */
  .cursor {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 200;
    width: 0;
    height: 0;
    pointer-events: none;

    @media (hover: none) {
      display: none;
    }
  }

  // A yellow tag that tilts in over clips
  .cursor-badge {
    position: absolute;
    left: 0;
    top: 0;
    padding: 0.55rem 0.85rem 0.45rem;
    translate: -50% -50%;
    rotate: -6deg;
    background: var(--color-acid);
    color: var(--color-ink);
    font-family: var(--font-condensed);
    font-size: 1.125rem;
    line-height: 1;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    white-space: nowrap;
    box-shadow: 4px 4px 0 var(--color-neon-pink);
    opacity: 0;
    transform: scale(0);
    transition:
      transform 0.35s cubic-bezier(0.34, 1.36, 0.64, 1),
      opacity 0.2s ease;

    &:lang(zh) {
      font-family: var(--font-sans);
      font-size: 0.9375rem;
      font-weight: 700;
    }
  }

  .cursor:global(.is-active) .cursor-badge {
    opacity: 1;
    transform: scale(1);
  }

  /* ===== REDUCED MOTION ===== */
  // No scroll-scrubbed or looping motion: everything sits still.
  @media (prefers-reduced-motion: reduce) {
    .hero-media,
    .hero-content {
      opacity: 1;
      transform: none;
    }

    .hero-video,
    .hero-badge,
    .badge-ring,
    .hero-line > span,
    .intro,
    .nav {
      animation: none;
    }

    .word {
      opacity: 1;
    }

    .reel-row {
      overflow-x: auto;
    }

    .chapter-card {
      transform: none;
    }

    .btn:hover,
    .nav-cta:hover,
    .member:hover .member-photo {
      transform: none;
    }
  }
</style>
