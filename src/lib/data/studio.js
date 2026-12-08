/**
 * Content for the CAY's Studio site.
 *
 * - Language-neutral data (video files, photos, links) lives in `projects`
 *   and `team`, so it is written once instead of once per language.
 * - Everything a visitor reads lives in `copy.en` / `copy.zh`. Projects and
 *   team members are looked up there by their `id`.
 *
 * Paths that start with "/" are files in `static/`. The page prefixes them
 * with `base` so they keep working on GitHub Pages.
 */

/**
 * One work sample: the full video, a short muted loop, and its poster.
 *
 * Export videos as SDR (Rec. 709). iPhones record HDR (HLG) by default, and
 * on HDR screens such clips glow far brighter than the rest of the page.
 * Check with `ffprobe -show_streams clip.mp4`: `color_transfer` should read
 * `bt709`, not `arib-std-b67`. On a Mac, ffmpeg can convert one with
 * VideoToolbox: `-vf scale_vt=color_matrix=bt709:color_primaries=bt709:
 * color_transfer=bt709` (decode with `-hwaccel videotoolbox
 * -hwaccel_output_format videotoolbox_vld`, then `hwdownload,format=p010le`).
 */
const clip = (name) => ({
  src: `/${name}.mp4`,
  preview: `/previews/${name}.mp4`,
  poster: `/previews/${name}.jpg`,
});

// `accent` picks the neon color used for that project's glow and labels.
export const projects = [
  {
    id: 'canopy',
    year: '2026',
    accent: 'cyan',
    videos: [clip('canopy1'), clip('canopy2')],
  },
  {
    id: 'lepro',
    year: '2026',
    accent: 'pink',
    videos: [clip('flashlight1'), clip('flashlight2')],
  },
  {
    id: 'homture',
    year: '2025',
    accent: 'acid',
    link: 'https://homture.com/',
    videos: [
      clip('homture1'),
      clip('homture2'),
      clip('homture3'),
      clip('homture4'),
    ],
  },
];

// `photoScale` zooms the photo inside its frame; `photoPosition` is a CSS
// object-position. Both were tuned per photo, so keep them with the photo.
export const team = [
  {
    id: 'alexa',
    name: 'Alexa Ge',
    photo: '/team/alexa.jpg',
    photoScale: 1.35,
    photoPosition: 'center center',
    website: '/Alexa Portfolio 2026.pdf',
  },
  {
    id: 'chrissy',
    name: 'Chrissy Wang',
    photo: '/team/chrissy.jpg',
    photoScale: 1,
    photoPosition: 'top center',
    website: 'https://xiaohuawang-chrissy.github.io/my-static-site-personal/',
  },
  {
    id: 'chloe',
    name: 'Chloe Chi',
    photo: '/team/chloe.jpg',
    photoScale: 1,
    photoPosition: 'top center',
    website: 'https://chcportfolio.cargo.site/',
  },
  {
    id: 'jade',
    name: 'Jade Sun',
    photo: '/team/jade.jpg',
    photoScale: 1.18,
    photoPosition: 'center center',
    website: 'https://www.jadesun.art/',
  },
  {
    id: 'leo',
    name: 'Leo Li',
    photo: '/team/leo.jpg',
    photoScale: 1.7,
    photoPosition: '30% center',
    website: 'https://github.com/h0ngxuanli',
  },
  {
    id: 'michelle',
    name: 'Michelle He',
    photo: '/team/michelle.jpg',
    photoScale: 1,
    photoPosition: 'center center',
    website: 'https://xhslink.cn/o/6VZ2zaHtd9h',
  },
];

// Still frames from the work samples, for the moving film strip.
const frame = (name) => `/previews/frames/${name}.jpg`;
export const reelRows = [
  [
    frame('canopy2-a'),
    frame('flashlight1-a'),
    frame('homture2-a'),
    frame('canopy1-b'),
    frame('homture3-a'),
    frame('flashlight2-b'),
    frame('homture1-a'),
    frame('canopy2-b'),
  ],
  [
    frame('homture4-a'),
    frame('flashlight1-b'),
    frame('canopy1-a'),
    frame('homture2-b'),
    frame('flashlight2-a'),
    frame('homture3-b'),
    frame('homture1-b'),
    frame('homture4-b'),
  ],
];

// The loop that floats next to each service when it is hovered.
export const serviceClips = [
  clip('canopy2'),
  clip('homture4'),
  clip('homture3'),
  clip('flashlight1'),
];

export const copy = {
  en: {
    meta: {
      title: "CAY's Studio — Social video from zero to viral",
      description:
        "CAY's Studio is a New York-based content studio founded by filmmakers, journalists, and documentary directors. We make social video for Chinese brands going global.",
    },
    nav: {
      home: "CAY's Studio — back to top",
      links: [
        { id: 'work', label: 'Work' },
        { id: 'services', label: 'Services' },
        { id: 'team', label: 'Team' },
        { id: 'contact', label: 'Contact' },
      ],
      cta: 'Get a quote',
      menu: 'Open menu',
      close: 'Close menu',
      switchLabel: 'Switch to Chinese',
    },
    hero: {
      eyebrow: 'Based in NYC',
      tagline: "Your product's first step from zero to viral.",
      cta1: 'See our work',
      cta2: 'Get a quote',
      steps: ['Script.', 'Cast.', 'Shoot.', 'Edit.'],
      stepsSub: 'From script to screen, we handle it all.',
      pause: 'Pause background video',
      play: 'Play background video',
      scroll: 'Scroll',
    },
    about: {
      label: 'Who we are',
      // `hl` segments get the neon gradient as they light up.
      manifesto: [
        { text: "CAY's Studio is a New York-based content studio founded by" },
        {
          text: 'filmmakers, journalists, and documentary directors.',
          hl: true,
        },
      ],
      stats: [
        { value: 5, suffix: '+', label: 'Years of experience' },
        { value: 24, suffix: 'h', label: 'Response time' },
        { prefix: '~', value: 50, label: 'Videos delivered in 10 days' },
      ],
    },
    reel: {
      label: 'Still frames from our recent work',
    },
    work: {
      label: 'Our work',
      heading: 'Sample projects.',
      intro: 'Creator ads and social feed videos for brands going global.',
      videos: 'videos',
      open: 'View project',
      play: 'Play',
      playVideo: 'Play video',
      close: 'Close',
      next: 'Next project',
      projects: {
        canopy: {
          category: 'Creator Ad · Outdoor Living',
          title: 'FlexPatio · Creator Ads',
          desc: 'Creator-led product ads for FlexPatio, a motorized retractable patio canopy. Each video is a hands-on, talk-to-camera demo shot in a native creator format — one-tap open and close, real backyard use through sun and rain, and a direct call to action. Two videos shown.',
        },
        lepro: {
          category: 'Creator Ad · Smart Lighting',
          title: 'Lepro · Creator Ads',
          desc: 'Creator-led product ads for Lepro, a smart lighting brand — the W1 AI Smart RGB Wall Lights and the LED pen flashlight. Each video is a hands-on, talk-to-camera review shot in a native creator format: unboxing, real-use scenarios at home, and a direct call to action. Two videos shown.',
        },
        homture: {
          category: 'Social Feed · AI Brand',
          title: 'Homture × iFlytek',
          desc: 'Social feed video production for Homture, a smart home brand developed with iFlytek. We handled scripting, shot all footage in a single day, and structured every clip to be reusable across at least two finished videos — delivering a total of ~50 videos within 10 days. Content spans product-only films with AI integration and actor-led narratives. Four selected videos shown.',
          linkLabel: 'Visit Homture',
        },
      },
      more: {
        body: "Want to see work in your category? Tell us about your product and we'll send you a sample video matched to it.",
        cta: 'Request a sample video',
      },
    },
    services: {
      label: 'What we do',
      heading: 'From script to screen.',
      intro:
        'We handle it all — scripting, creator casting, filming, and editing.',
      items: [
        'Video Production',
        'Copywriting & Scripting',
        'Documentary-Style Content',
        'Platform Strategy',
      ],
    },
    team: {
      label: 'Our team',
      heading: 'The people behind the lens.',
      visitSite: 'Visit website',
      members: {
        alexa: { role: 'Founder', linkLabel: 'View portfolio' },
        chrissy: { role: 'Video Director' },
        chloe: { role: 'Marketing Strategist' },
        jade: { role: 'Art Director' },
        leo: { role: 'Technical Support', linkLabel: 'GitHub' },
        michelle: {
          role: 'Video Concept & Technical Support',
          linkLabel: 'RedNote',
        },
      },
    },
    contact: {
      label: 'Get in touch',
      heading: ['Start a project', 'with us.'],
      body: "Tell us about your project and we'll get back to you within 24 hours.",
      fields: {
        email: 'Your email',
        msg: 'Tell us about your project',
        cta: 'Send message',
        sending: 'Sending…',
      },
      success: {
        heading: 'Message sent.',
        body: "We'll be in touch within 24 hours.",
        again: 'Send another message',
      },
      error: {
        heading: 'Something went wrong.',
        body: 'Your message could not be sent. Please try again or email us directly.',
        again: 'Try again',
      },
    },
    footer: {
      tagline: 'New York City',
      affiliation:
        "CAY's Studio is a creative studio of SpeedFa LLC, based in New York City.",
      copy: "© 2026 CAY's Studio",
      top: 'Back to top',
    },
  },

  zh: {
    meta: {
      title: "CAY's Studio — 从 0 到爆款的社媒视频",
      description:
        "CAY's Studio 由电影人、记者与纪录片导演在纽约共同创立，专注为中国品牌出海制作社媒视频内容。",
    },
    nav: {
      home: "CAY's Studio — 回到顶部",
      links: [
        { id: 'work', label: '作品' },
        { id: 'services', label: '服务' },
        { id: 'team', label: '团队' },
        { id: 'contact', label: '联系' },
      ],
      cta: '免费报价',
      menu: '打开菜单',
      close: '关闭菜单',
      switchLabel: '切换到英文',
    },
    hero: {
      eyebrow: '纽约工作室',
      tagline: '你的商品、品牌与功能，从 0 到 1 打造爆款的第一步。',
      cta1: '查看作品',
      cta2: '免费报价',
      steps: ['脚本', '达人', '拍摄', '剪辑'],
      stepsSub: '从脚本到成片，我们全流程负责。',
      pause: '暂停背景视频',
      play: '播放背景视频',
      scroll: '向下滚动',
    },
    about: {
      label: '关于我们',
      manifesto: [
        { text: "CAY's Studio 由" },
        { text: '电影人、记者与纪录片导演', hl: true },
        { text: '在纽约共同创立。' },
      ],
      stats: [
        { value: 5, suffix: '+', label: '从业年限' },
        { value: 24, suffix: 'h', label: '响应时间' },
        { prefix: '~', value: 50, label: '条视频 · 10 天交付' },
      ],
    },
    reel: {
      label: '近期作品画面',
    },
    work: {
      label: '作品展示',
      heading: '案例作品。',
      intro: '为出海品牌打造的达人广告与信息流视频。',
      videos: '条视频',
      open: '查看项目',
      play: '播放',
      playVideo: '播放视频',
      close: '关闭',
      next: '下一个项目',
      projects: {
        canopy: {
          category: '达人广告 · 户外生活',
          title: 'FlexPatio · 达人广告',
          desc: '为电动伸缩庭院遮阳棚品牌 FlexPatio 制作的达人出镜产品广告。每条视频以达人口播实拍的原生形式呈现一键开合、庭院遮阳挡雨的真实使用场景与直接的购买引导。此处展示2条。',
        },
        lepro: {
          category: '达人广告 · 智能照明',
          title: 'Lepro · 达人广告',
          desc: '为智能照明品牌 Lepro 制作的达人出镜产品广告，涵盖 W1 AI 智能 RGB 壁灯与 LED 笔形手电筒。每条视频以达人口播测评的原生形式呈现开箱上手、居家实用场景与直接的购买引导。此处展示2条。',
        },
        homture: {
          category: '信息流 · AI品牌',
          title: 'Homture × 科大讯飞',
          desc: '为科大讯飞联合开发的智能家居品牌 Homture 制作信息流视频内容。全程负责脚本撰写，一天内完成全部素材拍摄，每段素材可复用于至少两条成品视频，最终在10天内交付约50条视频。内容涵盖纯产品结合AI的影片与演员出镜叙事两种形式，此处展示4条精选。',
          linkLabel: '访问 Homture',
        },
      },
      more: {
        body: '想看与你品类相关的作品？告诉我们你的产品，我们会为你发送一条匹配的样片。',
        cta: '索取样片',
      },
    },
    services: {
      label: '服务内容',
      heading: '从脚本到成片。',
      intro: '从脚本撰写、达人对接，到拍摄与剪辑，我们全流程负责。',
      items: ['视频制作', '文案与脚本', '纪录片风格内容', '平台内容策略'],
    },
    team: {
      label: '团队介绍',
      heading: '镜头背后的人。',
      visitSite: '访问个人网站',
      members: {
        alexa: { role: '创始人', linkLabel: '查看作品集' },
        chrissy: { role: '视频导演' },
        chloe: { role: '市场策略' },
        jade: { role: '艺术总监' },
        leo: { role: '技术支持', linkLabel: 'GitHub' },
        michelle: { role: '视频创意 · 技术支持', linkLabel: '小红书' },
      },
    },
    contact: {
      label: '联系我们',
      heading: ['开启您的', '下一个项目'],
      body: '告诉我们您的需求，我们将在24小时内回复。',
      fields: {
        email: '您的邮箱',
        msg: '项目描述',
        cta: '发送消息',
        sending: '发送中…',
      },
      success: {
        heading: '消息已发送',
        body: '我们将在24小时内与您联系。',
        again: '再发一条',
      },
      error: {
        heading: '发送失败',
        body: '消息未能成功发送，请重试。',
        again: '重试',
      },
    },
    footer: {
      tagline: '纽约',
      affiliation:
        "CAY's Studio 是 SpeedFa LLC 旗下的创意工作室，总部位于纽约。",
      copy: "© 2026 CAY's Studio",
      top: '回到顶部',
    },
  },
};

/**
 * Split the manifesto into the units that light up one by one:
 * words for English, characters for Chinese.
 *
 * `g` (0→1) is how far along its highlighted phrase a token sits, so the
 * neon gradient can flow across the phrase instead of restarting per word.
 */
export function manifestoTokens(segments, language) {
  const tokens = [];
  for (const segment of segments) {
    const parts =
      language === 'zh'
        ? Array.from(segment.text)
        : segment.text.split(/\s+/).filter(Boolean);
    parts.forEach((text, i) => {
      tokens.push({
        text,
        hl: !!segment.hl,
        g: parts.length > 1 ? i / (parts.length - 1) : 0,
      });
    });
  }
  return tokens;
}
