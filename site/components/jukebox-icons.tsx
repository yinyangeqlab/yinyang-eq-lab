// Original illustrations from the Jukebox design, kept as inline vectors.
export const shelfIcons = {
  all: <>
    <circle cx="24" cy="24" r="18" fill="#14171a"/>
    <circle cx="24" cy="24" r="14.5" fill="none" stroke="#3b4248" strokeWidth="1"/>
    <circle cx="24" cy="24" r="11.5" fill="none" stroke="#3b4248" strokeWidth="1"/>
    <circle cx="24" cy="24" r="7.5" fill="#f2b84b"/>
    <circle cx="24" cy="24" r="7.5" fill="none" stroke="#d6952a" strokeWidth="1.5"/>
    <circle cx="24" cy="24" r="1.8" fill="#14171a"/>
    <path d="M11 17a15 15 0 0 1 6.5-6.5" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2.2" strokeLinecap="round"/>
    <path d="M37 31a15 15 0 0 1-6.5 6.5" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="2.2" strokeLinecap="round"/>
  </>,
  own: <>
    <path d="M8 43c0-9 7-14 16-14s16 5 16 14z" fill="#45c7ab"/>
    <path d="M19 30.5 24 36l5-5.5" fill="none" stroke="#2a9a82" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="24" cy="19" r="8.5" fill="#f3c9a5"/>
    <path d="M15.5 17.5c0-6 4-9 8.5-9s8.5 3 8.5 9c-3-.5-5-2-6.5-4.5-2 2.5-5.5 4-10.5 4.5z" fill="#5b3a26"/>
    <path d="M12.5 21v-3a11.5 11.5 0 0 1 23 0v3" fill="none" stroke="#14171a" strokeWidth="2.6" strokeLinecap="round"/>
    <rect x="9.5" y="18.5" width="5.5" height="9" rx="2.7" fill="#14171a"/>
    <rect x="33" y="18.5" width="5.5" height="9" rx="2.7" fill="#14171a"/>
  </>,
  fav: <>
    <path d="M24 7 28.6 18.7 41.1 19.4 31.4 27.4 34.6 39.6 24 32.8 13.4 39.6 16.6 27.4 6.9 19.4 19.4 18.7z" fill="#ffd166" stroke="#d9a53a" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M24 7 19.4 18.7 6.9 19.4 16.6 27.4 13.4 39.6 24 32.8z" fill="#ffe59a"/>
    <path d="M24 7 28.6 18.7 41.1 19.4 31.4 27.4 34.6 39.6 24 32.8 13.4 39.6 16.6 27.4 6.9 19.4 19.4 18.7z" fill="none" stroke="#d9a53a" strokeWidth="1.6" strokeLinejoin="round"/>
  </>,
  vocals: <>
    <path d="M24 34v7m-8 0h16M10 21a14 14 0 0 0 28 0" fill="none" stroke="#c2cde3" strokeWidth="3.5" strokeLinecap="round"/>
    <rect x="15" y="5" width="18" height="24" rx="9" fill="#ffd0ac"/>
    <path d="M24 5a9 9 0 0 1 9 9v6a9 9 0 0 1-9 9z" fill="#ec926f"/>
    <path d="M15 14h6m-6 5h6m6-5h6m-6 5h6" stroke="#783c4c" strokeWidth="2.25"/>
  </>,
  game: <>
    <path d="M11 14h26a7 7 0 0 1 7 7v7a7 7 0 0 1-12.5 4.3L30 30H18l-1.5 2.3A7 7 0 0 1 4 28v-7a7 7 0 0 1 7-7z" fill="#e3e6ec"/>
    <path d="M4 26v2a7 7 0 0 0 12.5 4.3L18 30h12l1.5 2.3A7 7 0 0 0 44 28v-2a7 7 0 0 1-12.5 2.3L30 26H18l-1.5 2.3A7 7 0 0 1 4 26z" fill="#b9bfca"/>
    <path d="M12.5 17h4v3.5H20v4h-3.5V28h-4v-3.5H9v-4h3.5z" fill="#20242a"/>
    <circle cx="31.5" cy="25" r="3" fill="#e5484d"/>
    <circle cx="37.5" cy="20" r="3" fill="#3b82f6"/>
    <rect x="21.5" y="18" width="5" height="2" rx="1" fill="#6b7280"/>
    <rect x="21.5" y="22" width="5" height="2" rx="1" fill="#6b7280"/>
  </>,
  classical: <>
    <g transform="rotate(32 24 24)"><rect x="22.4" y="4" width="3.2" height="16" fill="#2a1a10"/>
    <circle cx="24" cy="4.5" r="2.8" fill="#2a1a10"/>
    <path d="M20 7.5h8M20 10.5h8" stroke="#2a1a10" strokeWidth="1.6" strokeLinecap="round"/>
    <path d="M24 16c-5 0-8 2.6-8 6.2 0 1.9.9 3.2 2 4.3-2 1.3-3.2 3.4-3.2 6.1C14.8 38 18.8 42 24 42s9.2-4 9.2-9.4c0-2.7-1.2-4.8-3.2-6.1 1.1-1.1 2-2.4 2-4.3C32 18.6 29 16 24 16z" fill="#c9722a"/>
    <path d="M24 16c-5 0-8 2.6-8 6.2 0 1.9.9 3.2 2 4.3-2 1.3-3.2 3.4-3.2 6.1 0 2.3.8 4.3 2.2 5.9C16 30 18 22 24 16z" fill="#e08a3c"/>
    <path d="M19.5 26c-1.2 1.8-1.2 3.8 0 5.6M28.5 26c1.2 1.8 1.2 3.8 0 5.6" fill="none" stroke="#5a2c0e" strokeWidth="1.3" strokeLinecap="round"/>
    <rect x="20.5" y="31" width="7" height="1.6" rx=".8" fill="#f6e7c8"/>
    <path d="M22.3 35h3.4l-.6 5h-2.2z" fill="#2a1a10"/>
    <path d="M23.2 6v29M24.8 6v29" stroke="#f6e7c8" strokeWidth=".7"/>
    </g>
  </>,
  jazz: <>
    <path d="M28 20.5c5 0 9.5-3.5 13.5-9.5v26c-4-6-8.5-9.5-13.5-9.5z" fill="#f2c14e"/>
    <path d="M38 15.5c1.3-1.4 2.4-2.9 3.5-4.5v26c-1.1-1.6-2.2-3.1-3.5-4.5z" fill="#d49a2a"/>
    <rect x="5" y="22" width="24" height="4" rx="2" fill="#f2c14e"/>
    <rect x="2.5" y="20.5" width="4.5" height="7" rx="1.5" fill="#d49a2a"/>
    <path d="M11 26v5.5a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4V26" fill="none" stroke="#f2c14e" strokeWidth="3.2"/>
    <rect x="11.5" y="13" width="3.6" height="14" rx="1.2" fill="#fff3c9"/>
    <rect x="16.7" y="13" width="3.6" height="14" rx="1.2" fill="#fff3c9"/>
    <rect x="21.9" y="13" width="3.6" height="14" rx="1.2" fill="#fff3c9"/>
    <rect x="10.8" y="10.5" width="5" height="3" rx="1.5" fill="#d49a2a"/>
    <rect x="16" y="10.5" width="5" height="3" rx="1.5" fill="#d49a2a"/>
    <rect x="21.2" y="10.5" width="5" height="3" rx="1.5" fill="#d49a2a"/>
  </>,
  electronic: <>
    <rect x="4" y="11" width="40" height="27" rx="3.5" fill="#1d2228"/>
    <rect x="4" y="11" width="40" height="27" rx="3.5" fill="none" stroke="#3b444d" strokeWidth="1"/>
    <circle cx="11" cy="17.5" r="2.6" fill="#5eead4"/>
    <circle cx="18.5" cy="17.5" r="2.6" fill="#f472b6"/>
    <circle cx="26" cy="17.5" r="2.6" fill="#fde047"/>
    <path d="M11 17.5V15.5M18.5 17.5l1.5-1.3M26 17.5l-1.5-1.3" stroke="#1d2228" strokeWidth="1.2" strokeLinecap="round"/>
    <rect x="31" y="14.5" width="9.5" height="6" rx="1.2" fill="#0b3b36"/>
    <path d="M32.5 18l1.5-2 1.5 3 1.5-2.5 1.5 1.5" fill="none" stroke="#5eead4" strokeWidth="1" strokeLinejoin="round"/>
    <rect x="7" y="24" width="34" height="11" rx="1.2" fill="#f4f7f8"/>
    <path d="M11.86 24v11M16.71 24v11M21.57 24v11M26.43 24v11M31.29 24v11M36.14 24v11" stroke="#9aa3ad" strokeWidth=".8"/>
    <rect x="10.5" y="24" width="2.7" height="6.5" fill="#1d2228"/>
    <rect x="15.4" y="24" width="2.7" height="6.5" fill="#1d2228"/>
    <rect x="25.1" y="24" width="2.7" height="6.5" fill="#1d2228"/>
    <rect x="29.9" y="24" width="2.7" height="6.5" fill="#1d2228"/>
    <rect x="34.8" y="24" width="2.7" height="6.5" fill="#1d2228"/>
  </>,
  funk: <>
    <path d="M12 16v-5.5a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2V16" fill="none" stroke="#aeb6c0" strokeWidth="2.6"/>
    <rect x="4" y="15" width="40" height="25" rx="3.5" fill="#2a2f37"/>
    <rect x="4" y="15" width="40" height="6" rx="3" fill="#3a414b"/>
    <circle cx="13.5" cy="29.5" r="7" fill="#111418"/>
    <circle cx="13.5" cy="29.5" r="7" fill="none" stroke="#aeb6c0" strokeWidth="1.4"/>
    <circle cx="13.5" cy="29.5" r="3.2" fill="#f472b6"/>
    <circle cx="34.5" cy="29.5" r="7" fill="#111418"/>
    <circle cx="34.5" cy="29.5" r="7" fill="none" stroke="#aeb6c0" strokeWidth="1.4"/>
    <circle cx="34.5" cy="29.5" r="3.2" fill="#f472b6"/>
    <rect x="20.5" y="24" width="7" height="6.5" rx="1" fill="#fde047"/>
    <circle cx="22.5" cy="27.2" r="1.1" fill="#2a2f37"/>
    <circle cx="25.5" cy="27.2" r="1.1" fill="#2a2f37"/>
    <rect x="20.5" y="33" width="2.8" height="2.2" rx=".6" fill="#aeb6c0"/>
    <rect x="24.7" y="33" width="2.8" height="2.2" rx=".6" fill="#e5484d"/>
    <circle cx="9" cy="18" r="1" fill="#5eead4"/>
    <circle cx="12.5" cy="18" r="1" fill="#fde047"/>
  </>,
  ambient: <>
    <path d="M34 28.5A13.5 13.5 0 1 1 21 8a10.5 10.5 0 0 0 13 20.5z" fill="#fde9a8"/>
    <circle cx="16.5" cy="22" r="2" fill="#f0d47e"/>
    <circle cx="21" cy="29" r="1.3" fill="#f0d47e"/>
    <path d="M35 5l1.5 3.9 3.9 1.5-3.9 1.5L35 15.8l-1.5-3.9-3.9-1.5 3.9-1.5z" fill="#fff"/>
    <path d="M41 18l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" fill="#fff"/>
    <path d="M14 42a5.5 5.5 0 0 1 .8-10.9 7.5 7.5 0 0 1 14 1.7A4.7 4.7 0 0 1 33.5 42z" fill="#cdd7ff"/>
    <path d="M24 42a4 4 0 0 1 1.5-7.7 5.5 5.5 0 0 1 10.3 1.2A3.6 3.6 0 0 1 39 42z" fill="#e6ebff"/>
  </>,
  folk: <>
    <path d="M26 22 40.5 7.5" stroke="#5a351c" strokeWidth="4.6" strokeLinecap="butt"/>
    <path d="M37.5 7 41 3.5l3.5 3.5L41 10.5z" fill="#2a1a10"/>
    <circle cx="43.5" cy="4.5" r="1.1" fill="#f6e7c8"/>
    <circle cx="38.5" cy="4" r="1.1" fill="#f6e7c8"/>
    <circle cx="44" cy="9.5" r="1.1" fill="#f6e7c8"/>
    <circle cx="17.5" cy="31" r="11.5" fill="#d98d3a"/>
    <circle cx="27" cy="21" r="7.5" fill="#d98d3a"/>
    <path d="M8 37.5A11.5 11.5 0 0 1 13 20.5 20 20 0 0 0 8 37.5z" fill="#eca652"/>
    <circle cx="21.5" cy="26.5" r="4" fill="#3b2416"/>
    <circle cx="21.5" cy="26.5" r="5.2" fill="none" stroke="#f6e7c8" strokeWidth=".9"/>
    <path d="m11.5 33 4.5 4.5" stroke="#3b2416" strokeWidth="2.6" strokeLinecap="round"/>
    <path d="M13.2 35.8 39.5 7.5M14.5 34.5 40.5 8.5" stroke="#f6e7c8" strokeWidth=".7"/>
  </>,
  world: <>
    <circle cx="24" cy="24" r="18" fill="#3aa0e0"/>
    <path d="M12.5 13c3.5-2.5 8-3 10.5-.5s1 4.5-1.5 5.5-2 5-5.5 5.5-6.5-1.5-7.5-4 1-4.5 4-6.5zM27 23.5c3.5-1.5 8-.5 9.5 3s-1 8-4.5 9.5-6-1-6.5-4.5-1.5-6.5 1.5-8zM31 9.5c2.5-.5 5 .5 6.5 2.5s.5 4-2 4-3.5-1-5-2.5-1.5-3.5.5-4zM17 32c2 0 3.5 1.5 3.5 4s-1 5-3 4.5-3.5-2-4-4.5 1.5-4 3.5-4z" fill="#6ccb6a"/>
    <path d="M12.5 13c3.5-2.5 8-3 10.5-.5-4 .5-8 2-11.5 5-1 .9-2.5 2.2-3 3.5-.5-3 1-5.5 4-8z" fill="#8fe08a"/>
    <path d="M11.5 15.5a16 16 0 0 1 6-5.5" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round"/>
    <circle cx="24" cy="24" r="18" fill="none" stroke="#1f6fa8" strokeWidth="1.5"/>
  </>,
  experimental: <>
    <path d="M20.5 7v11L10.5 36a4.3 4.3 0 0 0 3.8 6.5h19.4a4.3 4.3 0 0 0 3.8-6.5L27.5 18V7z" fill="#e8f3f5" fillOpacity=".22"/>
    <path d="M16 26.5h16L37.5 36a4.3 4.3 0 0 1-3.8 6.5H14.3a4.3 4.3 0 0 1-3.8-6.5z" fill="#6dfc9a"/>
    <path d="M16 26.5c3-1.5 5 1.5 8 0s5 1.5 8 0l1.2 2H14.8z" fill="#b6ffcf"/>
    <circle cx="19.5" cy="35" r="2" fill="#d9ffe6"/>
    <circle cx="27" cy="32.5" r="1.4" fill="#d9ffe6"/>
    <circle cx="24.5" cy="38.5" r="1.1" fill="#d9ffe6"/>
    <circle cx="25" cy="20.5" r="1.5" fill="#6dfc9a"/>
    <circle cx="22.5" cy="14.5" r="1.1" fill="#6dfc9a"/>
    <path d="M20.5 7v11L10.5 36a4.3 4.3 0 0 0 3.8 6.5h19.4a4.3 4.3 0 0 0 3.8-6.5L27.5 18V7" fill="none" stroke="#e8f3f5" strokeWidth="2.2" strokeLinejoin="round"/>
    <path d="M18 6.5h12" stroke="#e8f3f5" strokeWidth="3" strokeLinecap="round"/>
  </>,
  rock: <>
    <g transform="rotate(32 24 24)"><rect x="22.3" y="6" width="3.4" height="18" fill="#3b2416"/>
    <path d="M20 1.5h8l-1.5 6h-5z" fill="#14171a"/>
    <path d="M24 19 9.5 44l9.5-3 5-10 5 10 9.5 3z" fill="#e5484d"/>
    <path d="M24 19 9.5 44l9.5-3 5-10z" fill="#f2666a"/>
    <rect x="20.5" y="23" width="7" height="2.2" rx=".6" fill="#f4f7f8"/>
    <rect x="20.5" y="27" width="7" height="2.2" rx=".6" fill="#f4f7f8"/>
    <path d="M23.2 3v27M24.8 3v27" stroke="#f6e7c8" strokeWidth=".7"/>
    <circle cx="29" cy="35" r="1.3" fill="#14171a"/>
    <circle cx="19" cy="35" r="1.3" fill="#14171a"/>
    </g>
  </>,
};

export const viewIcons = {
  "Small covers": <><path d="M4 5h4v4H4zM4 15h4v4H4zM12 7h8M12 17h8"/></>,
  "Large covers": <><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></>,
  "Text only": <><path d="M5 7V5h14v2M12 5v14M9 19h6"/></>,
};
