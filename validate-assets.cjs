const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = __dirname;
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
if (source.includes('cc-unlocked-eggs') || source.includes('localStorage')) {
  console.error('Egg unlock state must reset when a new page session starts.');
  process.exit(1);
}
const setup = source.split('const sets =')[0] + '\nglobalThis.__catalog = catalog; globalThis.__zIndexForAsset = zIndexForAsset; globalThis.__shouldRaiseBottom = shouldRaiseBottom;';
const context = {};
vm.createContext(context);
vm.runInContext(setup, context);

const copyContext = {};
vm.createContext(copyContext);
vm.runInContext(source.split('const state =')[0] + '\nglobalThis.__bottomHints = bottomHints; globalThis.__eggInfo = eggInfo; globalThis.__sets = sets;', copyContext);

const missing = [];
for (const group of Object.values(context.__catalog)) {
  for (const item of group.items) {
    for (const asset of [item.preview, ...(item.assets || []), ...(item.extra || [])]) {
      if (asset && !fs.existsSync(path.join(root, asset))) missing.push(asset);
    }
    for (const variant of Object.values(item.variants || {})) {
      if (variant.preview && !fs.existsSync(path.join(root, variant.preview))) missing.push(variant.preview);
      for (const asset of variant.assets || []) {
        if (!fs.existsSync(path.join(root, asset))) missing.push(asset);
      }
    }
  }
}

if (missing.length) {
  console.error('Missing asset paths:\n' + [...new Set(missing)].join('\n'));
  process.exit(1);
}

const z = context.__zIndexForAsset;
const orderedLayers = [1,2,3,4,5,6,7,8,9,10,11].map((layer) => z(`穿搭素材图/${layer}_测试/素材.png`));
if (!orderedLayers.every((value, index) => index === 0 || orderedLayers[index - 1] > value)) {
  console.error('Layer order is not 1 (front) through 11 (back).');
  process.exit(1);
}
const regularTop = z('穿搭素材图/6_上衣/普通上衣.png');
const regularBottom = z('穿搭素材图/7_下装/普通下装.png');
const specialBottom = z('穿搭素材图/7_下装/F_儿童节x.png', { front: true });
if (!(regularTop > regularBottom && specialBottom > regularTop)) {
  console.error('Top/bottom layering exceptions are not respected.');
  process.exit(1);
}
const hair = z('穿搭素材图/3_发型/顺毛h.png');
const unicornTop = z('穿搭素材图/6_上衣/E_独角兽s.png', { aboveHair: true });
if (!(unicornTop > hair)) {
  console.error('Unicorn top must render above hair.');
  process.exit(1);
}
const childhoodTop = context.__catalog.top.items.find((item) => item.key === 'childhood');
const childhoodTie = childhoodTop?.extra?.find((asset) => asset.endsWith('4_中层/F_儿童节领带.png'));
if (!childhoodTop?.assets?.[0].endsWith('6_上衣/F_儿童节s.png') || !childhoodTie ||
    !(z(childhoodTie) > z(childhoodTop.assets[0]))) {
  console.error('Childhood tie must render above the childhood top.');
  process.exit(1);
}
if (!context.__shouldRaiseBottom({ key: 'hanbok' }, { key: 'hanbok', front: true }) ||
    !context.__shouldRaiseBottom({ key: 'unicorn' }, { key: 'hanbok', front: true })) {
  console.error('Special bottom order must apply whenever the special bottom is selected.');
  process.exit(1);
}
const bottoms = context.__catalog.bottom.items;
const doctorBottom = bottoms.find((item) => item.key === 'doctor');
if (bottoms.length !== 21 || bottoms.some((item) => item.key === 'hp') ||
    !doctorBottom?.preview.endsWith('f_下装橱窗/TT_医生x.png') ||
    !doctorBottom?.assets?.[0].endsWith('7_下装/T_医生x.png') || doctorBottom?.egg != null) {
  console.error('HP and doctor bottoms were not merged into the doctor bottom option.');
  process.exit(1);
}
const eggMaterials = [
  ['top','hp','hp'],
  ['accessory','manservant','manservant'], ['top','manservant','manservant'], ['bottom','manservant','manservant'],
  ['accessory','rabbit','rabbit'], ['top','rabbit','rabbit'], ['bottom','rabbit','rabbit']
];
for (const [category, key, egg] of eggMaterials) {
  const item = context.__catalog[category].items.find((entry) => entry.key === key);
  if (item?.egg !== egg) {
    console.error(`${category} material ${key} is not protected by its egg lock.`);
    process.exit(1);
  }
}
const missingHints = bottoms.filter((item) => !copyContext.__bottomHints[item.key]);
if (missingHints.length) {
  console.error('Missing bottom hints: ' + missingHints.map((item) => item.key).join(', '));
  process.exit(1);
}
const expectedEggs = {
  hp: ['最喜欢玩的游戏', ['大富翁','冒险岛','贪吃蛇'], '冒险岛'],
  manservant: ['最喜欢吃的食物', ['水拌生鱼片','猪肉汤饭','薄荷巧克力'], '水拌生鱼片'],
  rabbit: ['为宠物写的歌是', ['Tonight','Epiphany','Awake'], 'Tonight']
};
for (const [key, [question, options, answer]] of Object.entries(expectedEggs)) {
  const actual = copyContext.__eggInfo[key];
  if (actual?.question !== question || actual?.answer !== answer || JSON.stringify(actual?.options) !== JSON.stringify(options)) {
    console.error('Egg question mismatch: ' + key);
    process.exit(1);
  }
}
const hpSet = copyContext.__sets.find((set) => set.key === 'hp');
if (hpSet?.needs?.bottom !== 'doctor') {
  console.error('HP set does not use the shared doctor bottom.');
  process.exit(1);
}
console.log('All wardrobe assets exist and layer rules pass.');
