export default function Night() {
  return (
    <svg
      className="night"
      viewBox="0 0 480 340"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#172357" />
          <stop offset=".5" stopColor="#566dc0" />
          <stop offset=".78" stopColor="#ffa895" />
        </linearGradient>
        <linearGradient id="road" x2="0" y2="1">
          <stop stopColor="#ffdda3" />
          <stop offset="1" stopColor="#b98ca3" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#ffdf87" stopOpacity=".8" />
          <stop offset="1" stopColor="#ffdc86" stopOpacity="0" />
        </radialGradient>
        <g id="lamp">
          <path d="M0 0v141m-2 0h4" stroke="#132744" strokeWidth="5" />
          <path
            d="M0 10Q1 -11 24 -4"
            fill="none"
            stroke="#132744"
            strokeWidth="4"
          />
          <path d="M13 1h24l-6 -7H19Z" fill="#142542" />
          <path d="M16 1h18l78 140H-41Z" fill="#ffd67b" opacity=".13" />
          <circle cx="25" cy="6" r="53" fill="url(#halo)" />
          <rect x="16" y="1" width="18" height="6" rx="3" fill="#fffbc6" />
        </g>
        <g id="tree">
          <path d="M0 0v-60" stroke="#142440" strokeWidth="5" />
          <path
            d="M0 -18C-47 -17 -16 -104 0 -110C13 -107 48 -19 0 -18"
            fill="currentColor"
          />
          <path
            d="M0 -6v-68m0 40l13 -21m-13 9l-11 -16"
            stroke="#132c45"
            strokeWidth="2"
            fill="none"
          />
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0h480v340H0z" />
      {Array.from({ length: 60 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 73) % 480}
          cy={(i * i * 31) % 157}
          r={(i % 3) * 0.45 + 0.5}
          fill="#fff9db"
          opacity=".76"
        />
      ))}
      <circle cx="332" cy="82" r="62" fill="url(#halo)" opacity=".46" />
      <path d="M340 56a26 26 0 1 0 16 37q-38 6 -16 -37" fill="#fff3bb" />
      <path
        d="M81 81h12m-6 -6v12m120 26h9m-4 -5v10m178 -22h10m-5 -5v10"
        stroke="#fff7bb"
        strokeWidth="2"
      />
      <path d="M0 140Q99 114 206 195Q330 116 480 153V310H0" fill="#5361a0" />
      {Array.from({ length: 24 }, (_, i) => (
        <g key={i} transform={`translate(${i * 21} ${144 + ((i * 37) % 60)})`}>
          <rect
            width="24"
            height="90"
            fill={["#343e75", "#3f508b", "#293c72"][i % 3]}
          />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((j) => (
            <rect
              key={j}
              x={4 + (j % 3) * 6}
              y={7 + Math.floor(j / 3) * 10}
              width="3"
              height="5"
              fill={(j * i + 2) % 5 < 2 ? "#ffda95" : "#6575a3"}
            />
          ))}
        </g>
      ))}
      <path d="M0 184Q180 234 290 216T480 179V340H0" fill="#1c5260" />
      <path d="M0 215Q135 212 236 249Q372 243 480 195V340H0" fill="#12364a" />
      <path
        d="M277 219C213 236 363 232 284 256S196 289 339 340H82C93 275 222 265 269 250S216 232 277 219"
        fill="url(#road)"
      />
      <use
        href="#tree"
        transform="translate(410 229) scale(1.36)"
        color="#17485b"
      />
      <use
        href="#tree"
        transform="translate(470 258) scale(1.94)"
        color="#112b48"
      />
      <use
        href="#tree"
        transform="translate(53 234) scale(1.68)"
        color="#124459"
      />
      <use
        href="#tree"
        transform="translate(100 234) scale(.88)"
        color="#166064"
      />
      <use href="#lamp" transform="translate(247 173) scale(.38)" />
      <use href="#lamp" transform="translate(339 154) scale(-.74 .74)" />
      <use href="#lamp" transform="translate(133 93) scale(1.28)" />
      <path
        d="M0 240q64 -7 121 28L0 305m480 -76q-68 4 -139 46l139 35"
        fill="#21706b"
      />
      <path
        d="M0 220q45 4 57 53q35 -14 63 13L62 340H0M480 240q-44 -6 -62 39q-66 -18 -116 36l54 25h124"
        fill="#102840"
      />
      <g transform="translate(224 270)">
        <ellipse cy="35" rx="25" ry="4" fill="#573863" opacity=".35" />
        <path
          d="M-6 0l4 18 -7 12M6 0l2 30"
          fill="none"
          stroke="#182244"
          strokeWidth="8"
        />
        <path d="M-14 32h8m11 0h11" stroke="#fff4cc" strokeWidth="5" />
        <path
          d="M-16 -5l4 -21q11 -9 23 -1l8 20 -5 3 -5 -9 4 17h-26l2 -17 -1 10"
          fill="#ffb740"
        />
        <circle cy="-38" r="11" fill="#19203e" />
        <path d="M-10 -36q-8 17 11 13l9 -11" fill="#19203e" />
        <rect
          x="-10"
          y="-24"
          width="20"
          height="24"
          rx="7"
          fill="#326883"
          stroke="#16314c"
          strokeWidth="2"
        />
        <rect x="-7" y="-13" width="14" height="9" rx="3" fill="#65bdb7" />
      </g>
      {[32, 76, 112, 388, 434, 456].map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={270 + ((i * 13) % 36)}
          r="2"
          fill="#ffd775"
        />
      ))}
    </svg>
  );
}
