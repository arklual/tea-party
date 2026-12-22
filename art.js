// Рисунки: стакан в подстаканнике и гости вечеринки.
window.glassArt = () => `
<svg class="glass" viewBox="0 0 420 460" aria-hidden="true">
  <defs>
    <linearGradient id="tea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8741c"/><stop offset="1" stop-color="#8f2410"/></linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#083f30"/><stop offset=".3" stop-color="#17805f"/><stop offset=".62" stop-color="#0b5a43"/><stop offset="1" stop-color="#07382b"/></linearGradient>
  </defs>
  <ellipse cx="205" cy="432" rx="165" ry="18" fill="#c86a10" opacity=".35"/>
  <g class="steam" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".75">
    <path d="M150 78c-22-20 18-32 0-60"/><path d="M200 70c-22-20 18-32 0-60"/><path d="M250 78c-22-20 18-32 0-60"/>
  </g>
  <path d="M292 232c86-22 98 126-4 122" fill="none" stroke="url(#metal)" stroke-width="22" stroke-linecap="round"/>
  <path d="M106 104h198l-12 300H118z" fill="#fff" opacity=".5"/>
  <path d="M109 150h192l-10 250H119z" fill="url(#tea)"/>
  <ellipse cx="205" cy="150" rx="96" ry="13" fill="#f59a3c"/>
  <path d="M252 60 216 300" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/>
  <ellipse cx="254" cy="50" rx="13" ry="21" transform="rotate(9 254 50)" fill="#fff"/>
  <g transform="translate(128 118) rotate(-14)">
    <circle r="43" fill="#ffc21a"/><circle r="36" fill="#fff6c9"/>
    ${[0,45,90,135,180,225,270,315].map(a=>`<path transform="rotate(${a})" d="M-10-31Q0-36 10-31L0-5z" fill="#ffd84a"/>`).join('')}
  </g>
  <ellipse cx="205" cy="104" rx="99" ry="13" fill="none" stroke="#fff" stroke-width="5" opacity=".9"/>
  <path d="M122 172l7 48" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".6"/>
  <path d="M106 232h198l-9 172q-1 14-16 14H131q-15 0-16-14z" fill="url(#metal)"/>
  <path d="M100 224h210v18H100zM108 402h194l10 22H98z" fill="#07382b"/>
  <g fill="none" stroke="#ffd34d" stroke-width="4" stroke-linecap="round">
    <path d="M205 262v122M205 284c-26-22-52-4-44 18s36 12 44-6c8 18 36 28 44 6s-18-40-44-18M205 340c-26-22-52-4-44 18s36 12 44-6c8 18 36 28 44 6s-18-40-44-18"/>
    <path d="M124 262v122M286 262v122"/>
  </g>
  <path d="M288 112c34 8 46 46 48 92" fill="none" stroke="#fff" stroke-width="4"/>
  <g class="swing"><path d="M322 202h30l14 16v52h-58v-52z" fill="#fff"/><circle cx="337" cy="214" r="4" fill="#e8741c"/>
  <path d="M337 256c-20-12-12-30 0-30s20 18 0 30z" fill="#0b5a43"/></g>
</svg>`;

const INK = '#2a120a';
const eyes = '<circle cx="78" cy="98" r="6"/><circle cx="122" cy="98" r="6"/>';
const faces = {
  '': `${eyes}<path d="M88 122h24" class="ln"/>`,
  'Душа компании': `${eyes}<path d="M76 114h48q-4 24-24 24t-24-24z"/><path d="M72 40 100-8l28 48z" fill="#e8481c"/><path d="M84 20l33 0" stroke="#ffd34d" stroke-width="7"/><circle cx="100" cy="-9" r="9" fill="#ffd34d"/>`,
  'Тихий': `<path d="M70 98q8 8 16 0M114 98q8 8 16 0M92 122q8 5 16 0" class="ln"/>`,
  'Модный': `<path d="M58 88h84M62 88h34v8q-2 14-17 14t-17-14zM104 88h34v8q-2 14-17 14t-17-14z" stroke="${INK}" stroke-width="4"/><path d="M90 126q12 6 20-4" class="ln"/>`,
  'Строгий': `${eyes}<path d="M66 82l24 8M134 82l-24 8M86 124h28" class="ln"/><path d="M100 152 76 140v24zM100 152l24-12v24z" fill="#e8481c"/>`,
  'Домашний': `${eyes}<path d="M84 116q16 16 32 0" class="ln"/><circle cx="62" cy="114" r="9" fill="#ff8f6b"/><circle cx="138" cy="114" r="9" fill="#ff8f6b"/><path d="M100 34C74 16 88-4 100 10c12-14 26 6 0 24z" fill="#e8481c"/>`,
  'Скучный': `<path d="M68 94h20a10 10 0 0 1-20 0zM112 94h20a10 10 0 0 1-20 0z"/><path d="M64 94h28M108 94h28M88 126l26-3" class="ln"/>`,
  'Статусный': `${eyes}<circle cx="122" cy="98" r="15" fill="none" stroke="#d98a00" stroke-width="4"/><path d="M137 100q8 20 2 40" fill="none" stroke="#d98a00" stroke-width="3"/><path d="M88 122q12 8 26-2" class="ln"/><path d="M68 40h64M78 40V-8h44v48z" stroke="${INK}" stroke-width="7"/><path d="M80 28h40" stroke="#e8481c" stroke-width="9"/>`,
  'Чудаковатый': `<circle cx="78" cy="98" r="13" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="82" cy="95" r="5"/><circle cx="122" cy="98" r="7"/><path d="M80 118q18 20 40-4" class="ln"/><path d="M100 40q-24-18-4-26t0-22" class="ln"/>`
};
window.guestArt = (trait, color = '#ffd34d') => `
<svg class="guest" viewBox="0 -24 210 224" aria-hidden="true" fill="${INK}">
  <ellipse cx="100" cy="188" rx="74" ry="9" fill="#f3e6d8"/>
  <path d="M150 72c50-10 50 66-6 58" fill="none" stroke="${INK}" stroke-width="18"/><path d="M150 72c50-10 50 66-6 58" fill="none" stroke="${color}" stroke-width="9"/>
  <path d="M46 44h108v70q0 58-54 58t-54-58z" fill="${color}" stroke="${INK}" stroke-width="5"/>
  <ellipse cx="100" cy="44" rx="54" ry="11" fill="#b63e12" stroke="${INK}" stroke-width="5"/>
  <path d="M78 172l-5 14M122 172l5 14" class="ln"/>
  ${faces[trait] || faces['']}
</svg>`;
