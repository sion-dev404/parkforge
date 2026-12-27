import fs from 'fs';
const x = fs.readFileSync(new URL('../CrazyCoasterPark.rbxlx', import.meta.url), 'utf8');
const re = /<Item class="(Part|SpawnLocation)" referent="[^"]*"><Properties><string name="Name">([^<]*)<\/string><bool name="Anchored">true<\/bool><CoordinateFrame name="CFrame">(.*?)<\/CoordinateFrame><Vector3 name="size"><X>([^<]+)<\/X><Y>([^<]+)<\/Y><Z>([^<]+)<\/Z><\/Vector3><Color3uint8 name="Color3uint8">(\d+)<\/Color3uint8>(?:<token name="Material">(\d+)<\/token>)?(?:<token name="shape">(\d+)<\/token>)?/g;
const out = []; let m;
while ((m = re.exec(x))) {
  const v = {}; for (const a of m[3].matchAll(/<(\w+)>([^<]+)<\/\w+>/g)) v[a[1]] = +a[2];
  const c = (+m[7]) & 0xffffff;
  out.push([m[2], v.X, v.Y, v.Z, v.R00, v.R01, v.R02, v.R10, v.R11, v.R12, v.R20, v.R21, v.R22, +m[4], +m[5], +m[6], c, +(m[8] || 256), +(m[9] ?? 1)]);
}
fs.writeFileSync(new URL('./parts.json', import.meta.url), JSON.stringify(out));
console.log('parts', out.length, (JSON.stringify(out).length / 1024).toFixed(0) + ' KB');
