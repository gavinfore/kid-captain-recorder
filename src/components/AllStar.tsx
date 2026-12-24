// Original court mascot, drawn in the same palette as the recorder.
export default function AllStar() {
  return (
    <svg className="mascot" viewBox="0 0 510 442" fill="none" aria-hidden="true">
      <defs>
        <path id="spark" d="M0 -29Q4 -4 24 0Q4 4 0 29Q-4 4 -24 0Q-4 -4 0 -29Z" />
        <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.4" fill="#932727" opacity=".48" />
        </pattern>
      </defs>
      <ellipse fill="#182448" cx="253" cy="405" rx="145" ry="9" />
      <g stroke="#142043" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <g strokeWidth="3" fill="#ffd34a">
          <use href="#spark" transform="translate(85 104) rotate(12)" />
          <use href="#spark" transform="translate(440 257) rotate(-8) scale(.8)" />
          <use href="#spark" transform="translate(112 370) scale(.55)" />
        </g>
        <path stroke="#1846cb" d="M322 63l10 -23m7 34 22 -13M64 218l39 -5m-70 25 60 -6m-40 24 32 -3" />
        {/* Legs and high tops */}
        <path strokeWidth="22" d="M217 292q-26 75 -87 20m149 -19 55 68" />
        <g fill="#fffcf4">
          <path d="M140 296l18 29 -39 22 -23 -34Z" />
          <path fill="#214cda" d="M129 294l-30 35c-17 14 -62 -25 -64 -42 -3 -23 26 -19 48 -4l15 -13Z" />
          <path d="M99 329c-17 22 -72 -28 -69 -44q1 -13 13 -12c-7 13 35 49 56 56Z" />
          <path d="M79 282l-6 9m17 -5 -6 10m23 10 5 -6" strokeWidth="4" />
          <path d="M295 335l29 -21 32 37 -41 25Z" />
          <path fill="#214cda" d="M309 365l37 -27 15 9c45 -31 70 10 52 25l-82 25Z" />
          <path d="M324 388q70 -18 92 -32 10 10 -2 18 -36 20 -86 27Z" />
          <path d="M364 346l6 9m5 -14 6 10m-49 20 5 -3" strokeWidth="4" />
        </g>
        {/* Waving arm */}
        <path strokeWidth="21" d="M339 203q62 10 76 -64" />
        <g fill="#fffdf6">
          <path d="M397 144c-7 -28 -42 -45 -26 -56 10 -7 19 10 24 9l-6 -40c-2 -17 17 -18 20 -4l6 30 5 -47c3 -17 23 -14 21 3l-6 48 18 -33c9 -15 25 -5 18 11l-18 39c18 -16 35 -11 26 6 -11 21 -31 31 -45 43Z" />
          <path d="M395 97q30 5 24 29" strokeWidth="4" />
          <rect x="392" y="137" width="52" height="19" rx="9" transform="rotate(15 392 137)" />
        </g>
        {/* Basketball */}
        <circle cx="237" cy="192" r="130" fill="#ff8344" />
        <path
          fill="#ee5935"
          stroke="none"
          d="M117 153C110 300 329 331 359 157C400 322 162 393 112 214Q107 182 117 153"
        />
        <path
          fill="url(#dots)"
          stroke="none"
          d="M113 189C148 321 335 304 363 176C377 338 128 389 113 189"
        />
        <g strokeWidth="5">
          <path d="M119 138q41 4 60 -63M110 207q36 3 66 -11m164 -29 23 -10M162 297Q168 264 200 252M307 252q30 9 34 17M213 65q-20 22 -21 65m14 133q17 40 53 56" />
        </g>
        <path stroke="#ffbf80" strokeWidth="11" d="M143 126q10 -16 23 -23" />
        <g transform="rotate(-9 257 191)">
          <g fill="#142043" stroke="none">
            <ellipse cx="224" cy="170" rx="11" ry="25" />
            <ellipse cx="295" cy="170" rx="11" ry="25" />
          </g>
          <path d="M210 129q10 -9 21 -5m51 -1q13 -5 23 6" />
          <path fill="#142043" d="M211 211q44 18 98 -3c-9 62 -80 67 -98 3Z" />
          <path fill="#ff826f" stroke="none" d="M231 239q31 -18 54 2 -28 21 -54 -2" />
          <path d="M203 216l12 -10m88 -3 12 10" />
        </g>
        <path strokeWidth="21" d="M137 189q-70 25 -53 80" />
        <g fill="#fffcf4">
          <path d="M72 269q-12 25 12 38 35 14 50 -12c4 -12 -3 -17 -12 -18q14 -18 -4 -23l-20 6Z" />
          <path d="M122 277l-14 6m-11 19 9 -6" strokeWidth="4" />
          <rect x="58" y="258" width="50" height="18" rx="9" transform="rotate(-21 58 258)" />
        </g>
      </g>
    </svg>
  );
}
