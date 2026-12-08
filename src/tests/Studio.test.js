import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  clamp,
  mix,
  rangeProgress,
  easeInOutCubic,
  easeOutExpo,
  easeInOutExpo,
  pinProgress,
  travelProgress,
} from '$lib/actions/motion.js';
import {
  projects,
  team,
  reelRows,
  serviceClips,
  copy,
  manifestoTokens,
} from '$lib/data/studio.js';

// ---------- Motion math ----------

describe('motion math', () => {
  it('clamps to 0–1 by default, or to a given range', () => {
    expect(clamp(-0.5)).toBe(0);
    expect(clamp(0.25)).toBe(0.25);
    expect(clamp(4)).toBe(1);
    expect(clamp(12, 0, 10)).toBe(10);
  });

  it('mixes between two values', () => {
    expect(mix(10, 20, 0)).toBe(10);
    expect(mix(10, 20, 0.5)).toBe(15);
    expect(mix(10, 20, 1)).toBe(20);
  });

  it('re-maps progress onto a slice of the scroll', () => {
    expect(rangeProgress(0.1, 0.2, 0.6)).toBe(0);
    expect(rangeProgress(0.4, 0.2, 0.6)).toBeCloseTo(0.5);
    expect(rangeProgress(0.9, 0.2, 0.6)).toBe(1);
  });

  it('eases start at 0 and end at 1', () => {
    for (const ease of [easeInOutCubic, easeOutExpo, easeInOutExpo]) {
      expect(ease(0)).toBeCloseTo(0);
      expect(ease(1)).toBe(1);
    }
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
  });

  it('measures how far a pinned section has scrolled', () => {
    // A 3000px section with a 1000px sticky stage has 2000px of travel
    expect(pinProgress(100, 3000, 1000)).toBe(0);
    expect(pinProgress(-1000, 3000, 1000)).toBe(0.5);
    expect(pinProgress(-5000, 3000, 1000)).toBe(1);
    // No travel at all: flips from 0 to 1 once the section passes the top
    expect(pinProgress(10, 800, 800)).toBe(0);
    expect(pinProgress(-10, 800, 800)).toBe(1);
  });

  it('measures how far an element has travelled up the screen', () => {
    // 1000px screen, 200px element: 0 with its top at the bottom edge,
    // 1 once its bottom reaches the top edge
    expect(travelProgress(1000, 200, 1000)).toBe(0);
    expect(travelProgress(400, 200, 1000)).toBe(0.5);
    expect(travelProgress(-200, 200, 1000)).toBe(1);
  });
});

// ---------- Site content ----------

/**
 * Every key path in an object, e.g. "hero.cta1" or "about.stats[].label".
 * Array items are merged, because the two languages may split a sentence
 * into a different number of pieces.
 */
function keyPaths(value, prefix = '') {
  if (Array.isArray(value)) {
    return [
      `${prefix}[]`,
      ...value.flatMap((item) => keyPaths(item, `${prefix}[]`)),
    ];
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) =>
      keyPaths(child, prefix ? `${prefix}.${key}` : key)
    );
  }
  return [prefix];
}

const uniqueSorted = (list) => [...new Set(list)].sort();

describe('studio copy', () => {
  it('has the same fields in English and Chinese', () => {
    // A field missing from one language would show up blank on the page
    expect(uniqueSorted(keyPaths(copy.zh))).toEqual(
      uniqueSorted(keyPaths(copy.en))
    );
  });

  it('has the same number of stats, services and hero steps', () => {
    const { en, zh } = copy;
    expect(zh.about.stats).toHaveLength(en.about.stats.length);
    expect(zh.services.items).toHaveLength(en.services.items.length);
    expect(zh.hero.steps).toHaveLength(en.hero.steps.length);
  });

  it('has text for every project and team member in both languages', () => {
    for (const language of ['en', 'zh']) {
      const t = copy[language];
      for (const project of projects) {
        expect(t.work.projects[project.id]?.title, project.id).toBeTruthy();
        if (project.link) {
          expect(t.work.projects[project.id].linkLabel).toBeTruthy();
        }
      }
      for (const member of team) {
        expect(t.team.members[member.id]?.role, member.id).toBeTruthy();
      }
    }
  });

  it('only links the nav to sections that exist', () => {
    const ids = copy.en.nav.links.map((link) => link.id);
    expect(copy.zh.nav.links.map((link) => link.id)).toEqual(ids);
    expect(ids).toEqual(['work', 'services', 'team', 'contact']);
  });
});

describe('studio media', () => {
  // Vitest runs from the project root
  const staticDir = resolve(process.cwd(), 'static');
  const localPaths = [
    ...projects.flatMap((p) =>
      p.videos.flatMap((v) => [v.src, v.preview, v.poster])
    ),
    ...serviceClips.flatMap((v) => [v.preview, v.poster]),
    ...reelRows.flat(),
    ...team.map((m) => m.photo),
    ...team.map((m) => m.website).filter((url) => url.startsWith('/')),
  ];

  it('points at files that exist in static/', () => {
    // Paths must start with "/" so the page can prefix them with `base`
    const missing = localPaths.filter(
      (path) => !path.startsWith('/') || !existsSync(staticDir + path)
    );
    expect(missing).toEqual([]);
  });
});

describe('manifestoTokens', () => {
  const segments = [
    { text: 'We make video' },
    { text: 'for brands', hl: true },
  ];

  it('splits English into words and keeps the highlight flag', () => {
    const tokens = manifestoTokens(segments, 'en');
    expect(tokens.map((token) => token.text)).toEqual([
      'We',
      'make',
      'video',
      'for',
      'brands',
    ]);
    expect(tokens.map((token) => token.hl)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
  });

  it('spreads the gradient position across each segment', () => {
    const tokens = manifestoTokens(segments, 'en');
    expect(tokens.map((token) => token.g)).toEqual([0, 0.5, 1, 0, 1]);
  });

  it('splits Chinese into single characters', () => {
    const tokens = manifestoTokens([{ text: '中国品牌', hl: true }], 'zh');
    expect(tokens.map((token) => token.text)).toEqual(['中', '国', '品', '牌']);
  });
});
