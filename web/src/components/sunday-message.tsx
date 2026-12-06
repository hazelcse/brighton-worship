"use client";

import { useState } from "react";

type Message = {
  title: string;
  ref?: string;
  /** Only for people serving at a CM service (the Chinese ones). */
  cm?: true;
  /** Only after a Sunday service, not a Prayer & Praise (lunch, naps…). */
  sunday?: true;
  /** Only for worship leaders and vocalists. */
  singer?: true;
  /** Only for the band (the worship team), not the media crew. */
  band?: true;
  /** Only for the media crew. */
  media?: true;
  /** The smaller line under it; none for a one-line message. */
  line?: (service: string, at: string) => string;
};

/**
 * The late-night messages (12am-5am before a morning Sunday service they're serving at), one picked
 * at random per visit. `service` is its name ("EM Sunday Service"), `at` its time ("7:45am").
 * `cm`: only for people serving at a CM Sunday service (the Chinese ones). Added 6 Dec 2026, at the
 * owner's request.
 */
const SLEEP: Message[] = [
  { title: "Why are you still awake at this hour?", line: (s, at) => `${s} is at ${at}. Go to bed!` },
  { title: "Shouldn't you be asleep?", line: (s, at) => `${s} is at ${at}. Your bed misses you.` },
  { title: "Still up?", line: (_, at) => `The band needs you awake at ${at}, not now. Go to sleep!` },
  { title: "Nope. Not this again.", line: (s, at) => `${s} is at ${at}. Lights off, phone down, bed time right now.` },
  { title: "Tomorrow-you is begging you…", line: (s, at) => `…to sleep. ${s} is at ${at}.` },
  { title: "Put the phone down 👀", line: (s, at) => `I'm watching you. ${s} is at ${at}.` },
  { title: "“He gives to His beloved sleep”", ref: "Psalm 127:2", line: (s, at) => `Please take Him up on it. ${s} is at ${at}.` },
  { title: "Be still… and go to bed.", line: (s, at) => `${s} is at ${at}.` },
  { title: "Rest can be worship too.", line: (_, at) => `See you at ${at}, well rested.` },
  { title: "On the seventh day, the Lord rested.", line: (s, at) => `It's your turn. ${s} is at ${at}.` },
  { title: "...Maybe set a few more alarms?", line: (s, at) => `Or don't, I definitely trust you. See you for ${s} at ${at}.` },
  { title: "🌀 You are soooooo sleepy right now 🌀", line: (s, at) => `(subliminal messaging) See you for ${s} at ${at}.` },
  { title: "🐑... 🐑... 🐑...", line: (s, at) => `Your Shepherd is sending you some sheep to count. See you for ${s} at ${at}.` },
  // CM only.
  { cm: true, title: "惟有耶和华所亲爱的，必叫他安然睡觉", ref: "Psalm 127:2", line: (s, at) => `${s} is at ${at}. Go and rest.` },
  { cm: true, title: "我必安然躺下睡觉", ref: "Psalm 4:8", line: (s, at) => `So do it. ${s} is at ${at}.` },
  { cm: true, title: "还不睡？", line: (s, at) => `${s} is at ${at}. 快去睡觉！` },
  { cm: true, title: "早睡早起身体好", line: (s, at) => `是俗话说的. ${s} is at ${at}.` },
  { cm: true, title: "熬夜伤身！", line: (_, at) => `Your body needs to serve tomorrow at ${at}.` },
  { cm: true, title: "养精蓄锐", line: (s, at) => `Save it for worship. ${s} is at ${at}.` },
  { cm: true, title: "黑眼圈不好看哦", line: (s, at) => `Especially on stage! ${s} is at ${at}.` },
];

/**
 * The rise-and-shine messages (6am-7:45am on the day of an EM / CM Sunday service they're serving at),
 * one picked at random per visit, as SLEEP. Added 6 Dec 2026, at the owner's request.
 */
const RISE: Message[] = [
  { title: "Rise and Shine!", line: () => "Let's serve the Lord together" },
  { title: "Good morning ☀️", line: (s, at) => `${s} is at ${at}. Let's go!` },
  { title: "Let's get that bread!", line: (s, at) => `Or that bee hoon, or yong tau foo, or prata... 😋 ${s} is at ${at}.` },
  { title: "Coffee first ☕", line: (s, at) => `Then worship. ${s} is at ${at}.` },
  { title: "You're awake!", line: (_, at) => `I'm SO proud of you. See you at ${at}.` },
  { title: "This is the day the Lord has made", ref: "Psalm 118:24", line: (_, at) => `Let's rejoice and be glad in it. See you at ${at}.` },
  { title: "His mercies are new every morning", ref: "Lamentations 3:23", line: (s, at) => `So is your chance to serve. ${s} is at ${at}.` },
  { singer: true, title: "In the morning, Lord, you hear my voice", ref: "Psalm 5:3", line: (s, at) => `Warm it up. ${s} is at ${at}.` },
  { title: "Make a joyful noise!", ref: "Psalm 100:1", line: (_, at) => `But maybe not so loud, it's still early. See you at ${at}.` },
  { title: "Koel, koel...", line: (_, at) => `You're so early, I have to do the chirping! See you at ${at}.` },
  // The band only.
  { band: true, title: "Don't forget your in ears!", line: (_, at) => `Or your instrument. See you at ${at}.` },
  { band: true, title: "Sound check's calling", line: () => "Let's serve the Lord together." },
  // CM only.
  { cm: true, title: "早安你好！", line: (s, at) => `${s} is at ${at}. 一起来敬拜！` },
  { cm: true, title: "这是耶和华所定的日子", ref: "Psalm 118:24", line: () => "我们在其中要高兴欢喜！" },
  { cm: true, title: "每早晨这都是新的", ref: "Lamentations 3:23", line: (_, at) => `See you at ${at}.` },
  { cm: true, title: "早晨要高唱你的慈爱", ref: "Psalm 59:16", line: (s, at) => `${s} is at ${at}.` },
  { cm: true, title: "起床啦！", line: () => "Let's serve the Lord together." },
];

/**
 * The thank-you messages (after an EM / CM Sunday service they served at: 10:45am-12.15pm for CM, 1pm-2:30pm
 * for EM), one picked at random per visit, as SLEEP. Tapping the card sends up thumbs (ThanksCard).
 * Added 6 Dec 2026, at the owner's request.
 */
const THANKS: Message[] = [
  { title: "Thank you for your service today" },
  { title: "You did it! 🙌", line: () => "Thank you for serving today." },
  { title: "That was beautiful.", line: () => "Thank you for leading us into His presence." },
  { title: "Well done, good and faithful servant", ref: "Matthew 25:21", line: () => "Thank you for serving today." },
  { title: "Your labour in the Lord is not in vain", ref: "1 Corinthians 15:58", line: () => "Thank you for serving today." },
  {
    title: "Whatever you do, work at it with all your heart, as working for the Lord",
    ref: "Colossians 3:23",
    line: () => "And you did. Thank you!",
  },
  { title: "God is not unjust; He will not forget your work", ref: "Hebrews 6:10", line: () => "Neither will we. Thank you for serving!" },
  { title: "Service done ✅", line: () => "Now go and makan. You've earned it." },
  // Not after a Prayer & Praise (it ends at night).
  { sunday: true, title: "Time for lunch!", line: () => "Will it be Donki or Broadway? Regardless, thank you for serving today." },
  { sunday: true, title: "Nap time? 😴", line: () => "Post-service nap always hits different. Thank you for serving today." },
  // The media crew only.
  { media: true, title: "Thanks for running the show 🎥", line: () => "We couldn't see the lyrics without you." },
  // CM only.
  { cm: true, title: "辛苦了！", line: () => "Thank you for serving today." },
  { cm: true, title: "感谢你今天的服侍" },
  { cm: true, title: "好，你这又良善又忠心的仆人", ref: "Matthew 25:21", line: () => "谢谢你今天的服侍！" },
  { cm: true, title: "你们的劳苦在主里面不是徒然的", ref: "1 Corinthians 15:58", line: () => "Thank you for serving today." },
  { cm: true, sunday: true, title: "可以 roll 去 second service 了", line: () => "Don't forget your watering cans! Thank you for serving today." },
];

const SETS = { sleep: SLEEP, rise: RISE, thanks: THANKS };

/**
 * `seed` (0-1) picks the message. It's chosen on the server each render, but only the first one
 * counts: the home page refreshes itself every 30 seconds, and the message shouldn't change while
 * it's being read.
 */
export function SundayMessage({
  set,
  seed,
  service,
  at,
  cm,
  singer,
  band,
  pnp = false,
}: {
  set: keyof typeof SETS;
  seed: number;
  service: string;
  at: string;
  /** Serving at a CM service. */
  cm: boolean;
  /** A worship leader or vocalist there. */
  singer: boolean;
  /** On the worship team, not the media crew. */
  band: boolean;
  /** A Prayer & Praise (at night): leaves out the Sunday-only ones. */
  pnp?: boolean;
}) {
  const pool = SETS[set].filter((m) => (cm || !m.cm) && (singer || !m.singer) && (band || !m.band) && (!band || !m.media) && (!pnp || !m.sunday));
  const [pick] = useState(() => Math.min(pool.length - 1, Math.floor(seed * pool.length)));
  const m = pool[pick]!;
  return (
    // Spans, not paragraphs: the thank-you card puts this inside a button.
    <>
      <span className="font-display block text-2xl font-semibold leading-tight sm:text-4xl">
        {m.title}
        {m.ref && <span className="ml-2 align-middle text-sm font-normal opacity-70">({m.ref})</span>}
      </span>
      {m.line && <span className="mt-3 block text-sm opacity-80">{m.line(service, at)}</span>}
    </>
  );
}
