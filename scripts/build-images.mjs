// Dessine toutes les images de l'application (illustrations originales) : npm run images
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const C = { red: "#d2232a", deep: "#b3161d", ember: "#e8502f", gold: "#fcd116", green: "#00843f", leaf: "#0a9e4e", dark: "#0b5a30", night: "#10261b", clay: "#b5562b", clayDark: "#8c3d1c", sand: "#f0b35a", white: "#fff" };
const out = new URL("../public/", import.meta.url);
for (const d of ["images", "icons"]) mkdirSync(new URL(d, out), { recursive: true });

const star = (cx, cy, r, fill = C.gold) => {
  const p = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.382 : r;
    return `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)}`;
  });
  return `<polygon points="${p.join(" ")}" fill="${fill}"/>`;
};
const at = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;

// Baobab, pied à (0,0)
const baobab = (c = C.night) => `<g fill="${c}"><path d="M-22 0c10-40 6-90-2-128l-46-44 6-6 48 34-8-60 9-2 14 58 16-66 9 2-9 70 48-42 6 7-46 54c-6 40-8 84 6 123z"/>
<ellipse cx="-72" cy="-184" rx="40" ry="17"/><ellipse cx="-16" cy="-214" rx="44" ry="19"/><ellipse cx="42" cy="-222" rx="38" ry="17"/><ellipse cx="78" cy="-190" rx="36" ry="16"/></g>`;
// Case ronde à toit de paille, base à (0,0)
const hut = () => `<path d="M-40 0v-48h80V0z" fill="${C.clay}"/><path d="M8 0v-48h32V0z" fill="${C.clayDark}"/><path d="M-12 0v-30a10 10 0 0 1 20 0V0z" fill="${C.night}"/><path d="M-56-44L0-104l56 60z" fill="${C.sand}"/><path d="M0-104l56 60H14z" fill="#d6923a"/>`;
const road = (w, y, h) => `<rect y="${y}" width="${w}" height="${h}" fill="#26332c"/>${Array.from({ length: Math.ceil(w / 120) }, (_, i) => `<rect x="${i * 120 + 20}" y="${y + h / 2 - 4}" width="64" height="8" rx="4" fill="${C.gold}"/>`).join("")}`;
const sky = (w, h, a, b, c) => `<rect width="${w}" height="${h}" fill="${a}"/><rect y="${h * 0.4}" width="${w}" height="${h}" fill="${b}"/><rect y="${h * 0.56}" width="${w}" height="${h}" fill="${c}"/>`;

const wheel = (x) => `<g transform="translate(${x} 178)"><circle r="27" fill="${C.night}"/><circle r="13" fill="#cfd8d2"/><path d="M-13 0h26M0-13v26" stroke="${C.night}" stroke-width="4"/></g>`;
const bus = `
<g><rect x="70" y="16" width="70" height="28" rx="5" fill="${C.clay}"/><rect x="146" y="8" width="52" height="36" rx="5" fill="${C.gold}"/><rect x="204" y="20" width="84" height="24" rx="5" fill="${C.leaf}"/><path d="M60 44h250" stroke="${C.night}" stroke-width="5"/></g>
<path d="M22 60a16 16 0 0 1 16-16h352c26 0 40 14 46 40l10 46v48H22z" fill="${C.white}"/>
<path d="M22 122h424v24H22z" fill="${C.red}"/><path d="M22 146h424v32H22z" fill="${C.green}"/>
<g fill="${C.night}">${[40, 106, 172, 238].map((x) => `<rect x="${x}" y="62" width="58" height="46" rx="6"/>`).join("")}<rect x="308" y="62" width="42" height="112" rx="6"/><path d="M362 62h36c12 0 18 6 21 18l7 34h-64z"/></g>
<g fill="#fff" opacity=".16">${[40, 106, 172, 238].map((x) => `<path d="M${x + 8} 104l26-40h14l-26 40z"/>`).join("")}<path d="M372 110l24-46h12l-24 46z"/></g>
${star(190, 146, 23)}<rect x="432" y="136" width="14" height="14" rx="4" fill="${C.gold}"/>${wheel(104)}${wheel(382)}`;

// Scène large de 2400, centrée : le dessin principal occupe x = 400 à 2000
const hero = svg(2400, 800, `<rect width="2400" height="800" fill="${C.deep}"/><rect y="390" width="2400" height="410" fill="${C.red}"/><rect y="500" width="2400" height="300" fill="${C.ember}"/>
<g transform="translate(400 0)">${star(1180, 290, 170)}<path d="M-400 520C-260 480-130 580 0 550 180 480 330 540 520 500S900 460 1120 520 1420 470 1600 510 1860 550 2000 500V800H-400z" fill="${C.dark}"/><path d="M-400 590C-240 560-120 640 0 600 260 550 480 610 760 580S1320 550 1600 600 1860 570 2000 590V800H-400z" fill="${C.green}"/>
${at(1430, 610, 1.25, baobab())}${at(900, 590, 0.55, baobab())}${at(-250, 610, 0.9, baobab())}${at(1840, 604, 0.6, baobab())}
${at(1240, 625, 0.95, hut())}${at(1140, 632, 0.75, hut())}${at(640, 626, 0.6, hut())}</g>
<rect y="640" width="2400" height="160" fill="${C.leaf}"/>${road(2400, 660, 92)}<rect y="752" width="2400" height="48" fill="${C.green}"/>`);
// Décor de nuit : la route et le car sont ajoutés en CSS
const night = svg(1200, 360, `<rect width="1200" height="360" fill="#14211b"/>${[[90, 60], [210, 120], [330, 44], [470, 96], [640, 50], [720, 140], [1010, 70], [1130, 130], [40, 170], [560, 160]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#fff" opacity=".6"/>`).join("")}${star(860, 110, 74)}
<path d="M0 250c150-70 330-30 520-46s300-50 680 16v140H0z" fill="#0b3d22"/><path d="M0 290c260-40 520 10 760-14s300-10 440 10v74H0z" fill="#0a5c31"/>${at(190, 300, 0.7, baobab("#07100b"))}${at(1040, 300, 0.85, baobab("#07100b"))}${at(680, 304, 0.55, hut())}${at(610, 306, 0.42, hut())}`);

// Tour de terre avec ses pièces de bois (style soudanais)
const tower = (x, w, h, base) => `<path d="M${x - w / 2} ${base}L${x - w * 0.3} ${base - h}Q${x} ${base - h - 26} ${x + w * 0.3} ${base - h}L${x + w / 2} ${base}z" fill="#f3ead8"/><path d="M${x + w * 0.06} ${base}L${x + w * 0.08} ${base - h - 12}Q${x + w * 0.2} ${base - h - 12} ${x + w * 0.3} ${base - h}L${x + w / 2} ${base}z" fill="#d9c7a6"/>
${Array.from({ length: Math.floor(h / 34) }, (_, i) => `<path d="M${x - w * 0.42} ${base - 30 - i * 34}h${w * 0.84}" stroke="${C.clayDark}" stroke-width="5" stroke-dasharray="9 ${w * 0.22}"/>`).join("")}<circle cx="${x}" cy="${base - h - 20}" r="7" fill="${C.white}"/>`;
const cities = {
  bobo: `${sky(600, 400, C.gold, "#fbbf2b", "#f7a531")}<circle cx="470" cy="110" r="46" fill="${C.red}"/><path d="M0 300h600v100H0z" fill="${C.green}"/>
<path d="M120 320v-92h360v92z" fill="#f3ead8"/><path d="M120 228h360" stroke="${C.clayDark}" stroke-width="6" stroke-dasharray="10 18"/>${tower(170, 88, 178, 320)}${tower(430, 78, 140, 320)}${tower(300, 62, 118, 320)}${tower(236, 44, 96, 320)}${tower(366, 44, 96, 320)}
<path d="M284 320v-34a16 16 0 0 1 32 0v34z" fill="${C.clayDark}"/>${at(556, 326, 0.62, baobab(C.dark))}<path d="M0 320h600v80H0z" fill="${C.leaf}"/>`,
  ouaga: `${sky(600, 400, C.deep, C.red, C.ember)}${star(462, 104, 48)}<path d="M0 310h600v90H0z" fill="${C.green}"/>
<g fill="${C.dark}"><rect x="30" y="236" width="70" height="90"/><rect x="104" y="206" width="52" height="120"/><rect x="452" y="222" width="60" height="100"/><rect x="516" y="250" width="70" height="80"/></g>
<g fill="none" stroke="#f5efe2" stroke-width="16" stroke-linecap="round"><path d="M206 326c60-50 72-130 74-226"/><path d="M394 326c-60-50-72-130-74-226"/><path d="M262 326c22-60 28-140 30-226"/><path d="M338 326c-22-60-28-140-30-226"/></g>
<g fill="${C.gold}"><rect x="262" y="196" width="76" height="13" rx="6"/><rect x="246" y="244" width="108" height="13" rx="6"/></g><path d="M262 102h76l-14-34h-48z" fill="#f5efe2"/><path d="M300 34v36" stroke="#f5efe2" stroke-width="7"/><path d="M0 326h600v74H0z" fill="${C.leaf}"/>`,
  banfora: `${sky(600, 400, "#fde27a", C.gold, "#fbc02d")}<circle cx="120" cy="96" r="44" fill="${C.red}"/><path d="M0 180c90-60 170-30 250-46s230-30 350 6v260H0z" fill="${C.dark}"/>
<path d="M60 226h480l30 174H30z" fill="${C.clay}"/><path d="M60 226h480l10 54H50z" fill="${C.clayDark}"/>
<g fill="#eaf7f4"><path d="M150 214h70l8 70h34l10 116H120z"/><path d="M280 206h96l10 80h30l14 114H262z"/><path d="M430 218h46l8 76h20l10 106H420z"/></g><g stroke="#b9dfd8" stroke-width="5" fill="none"><path d="M176 220v170M202 230v160M306 216v170M336 212v180M362 220v170M450 226v164"/></g>
<path d="M0 372c100-20 200 12 300 0s200-14 300 0v28H0z" fill="#7cc4b8"/>${at(560, 262, 0.62, baobab(C.night))}${at(28, 244, 0.5, baobab(C.night))}`,
  savane: `${sky(600, 400, C.deep, C.red, C.ember)}${star(410, 130, 72)}<path d="M0 270c130-50 260 10 380-20s160-20 220 0v150H0z" fill="${C.dark}"/><path d="M0 304c200-30 380 20 600-6v102H0z" fill="${C.green}"/>${at(150, 330, 1.05, baobab())}${at(500, 316, 0.45, baobab())}<path d="M250 400c60-50 130-60 120-96h14c20 40-10 60 40 96z" fill="${C.sand}"/>`,
  village: `${sky(600, 400, "#fde27a", C.gold, "#fbb52c")}<circle cx="150" cy="120" r="54" fill="${C.red}"/><path d="M0 280c160-40 300 10 600-20v140H0z" fill="${C.leaf}"/>${at(500, 330, 0.9, baobab(C.dark))}${at(210, 330, 1.15, hut())}${at(340, 340, 0.95, hut())}${at(90, 336, 0.8, hut())}<path d="M0 330h600v70H0z" fill="${C.green}"/>`,
};

// Logo : un K. Le jambage est un ticket avec ses encoches, les bras sont deux routes aux couleurs du pays.
const mark = `<path fill="${C.gold}" d="M106 96h70a14 14 0 0 1 14 14V232a24 24 0 0 0 0 48V402a14 14 0 0 1-14 14h-70a14 14 0 0 1-14-14V280a24 24 0 0 0 0-48V110a14 14 0 0 1 14-14z"/><path fill="${C.red}" d="M202 250V202L294 100q5-4 11-4h87q10 0 3 8L256 250z"/><path fill="#00943f" d="M202 262V310L294 412q5 4 11 4h87q10 0 3-8L256 262z"/>`; // de (92,96) à (400,416)
const tile = (scale, corner = 0) => svg(512, 512, `<rect width="512" height="512" rx="${corner}" fill="#0c1410"/><g transform="translate(256 256) scale(${scale}) translate(-246 -256)">${mark}</g>`);
const icon = tile(1.05), maskable = tile(0.85), favicon = tile(1.28, 112);
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="92 96 308 320" width="308" height="320">${mark}</svg>`;

const files = { "images/nuit.svg": night, "images/bus.svg": svg(460, 208, bus), "images/logo.svg": logo, "icon.svg": favicon };
for (const [k, v] of Object.entries(cities)) files[`images/${k}.svg`] = svg(600, 400, v);
for (const [k, v] of Object.entries(files)) writeFileSync(new URL(k, out), v.replace(/\n\s*/g, ""));

const png = (src, size, name) => sharp(Buffer.from(src)).resize(size, size).png({ palette: true }).toFile(new URL(name, out).pathname.replace(/^\/([A-Z]:)/i, "$1").replaceAll("%20", " "));
const share = svg(1200, 630, `<svg width="1200" height="630" viewBox="600 85 1360 715" preserveAspectRatio="xMidYMax slice">${hero}</svg>${at(560, 372, 1.15, bus)}
<g font-family="Segoe UI, Arial, sans-serif" fill="#fff"><svg x="64" y="52" width="108" height="108" viewBox="0 0 512 512">${favicon}</svg><text x="194" y="136" font-size="84" font-weight="800">Kodaticket</text><text x="66" y="212" font-size="38" font-weight="600">Votre ticket de car, sans faire la queue</text></g>`);
await Promise.all([
  png(icon, 192, "icons/icon-192.png"), png(icon, 512, "icons/icon-512.png"), png(maskable, 512, "icons/maskable-512.png"), png(icon, 180, "icons/apple-180.png"),
  sharp(Buffer.from(share)).png({ palette: true }).toFile("public/images/partage.png"),
]);

// favicon.ico : trois tailles pour les anciens navigateurs et les favoris
const sizes = [16, 32, 48], shots = await Promise.all(sizes.map((n) => sharp(Buffer.from(favicon)).resize(n, n).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((n, i) => { const p = 6 + 16 * i; head[p] = n; head[p + 1] = n; head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(shots[i].length, p + 8); head.writeUInt32LE(offset, p + 12); offset += shots[i].length; });
writeFileSync(new URL("favicon.ico", out), Buffer.concat([head, ...shots]));

if (process.argv[2]) { // planche de contrôle
  const tiles = [[hero, 0, 0, 900], [svg(460, 208, bus), 920, 0, 420], [icon, 920, 230, 200], [maskable, 1140, 230, 200], ...Object.values(cities).map((c, i) => [svg(600, 400, c), (i % 4) * 340, 470 + Math.floor(i / 4) * 230, 325])];
  await sharp({ create: { width: 1360, height: 930, channels: 3, background: "#ddd" } })
    .composite(await Promise.all(tiles.map(async ([s, left, top, w]) => ({ input: await sharp(Buffer.from(s)).resize(w).png().toBuffer(), left, top })))).png().toFile(process.argv[2]);
}
