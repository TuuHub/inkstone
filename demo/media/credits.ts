// What the demo shows and lets hear, and whose it is. Everything here may be
// passed on: see each licence before adding to it.
// The receipts, the reports and the jade are drawn, and show nothing that exists.

export interface Credit { by: string; url: string; licence: 'Unsplash' | 'Pexels' | 'CC0'; size?: [width: number, height: number] }

const unsplash = (by: string, photo: string, ...size: [number, number]): Credit => ({ by, url: `https://unsplash.com/photos/${photo}`, licence: 'Unsplash', size });

const pexels = (by: string, photo: string, ...size: [number, number]): Credit => ({ by, url: `https://www.pexels.com/photo/${photo}/`, licence: 'Pexels', size });
const drawn = (...size: [number, number]): Credit => ({ by: 'Inkstone', url: 'https://github.com/TuuHub/inkstone', licence: 'CC0', size });

export const LICENCES: Record<Credit['licence'], string> = {
  Unsplash: 'https://unsplash.com/license',
  Pexels: 'https://www.pexels.com/license/',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
};

export const CREDITS: Record<string, Credit> = {
  'bokeh.jpg': unsplash('Surya Krishna', 'a-window-with-rain-drops-on-it-g3oYRikcePU', 1600, 900),
  'cat.jpg': unsplash('Martin Koloski', 'a-calico-cat-sitting-on-a-window-sill-RkaUK-s43Gc', 1600, 902),
  // The same cat, cut to its face.
  'cat-face.jpg': unsplash('Martin Koloski', 'a-calico-cat-sitting-on-a-window-sill-RkaUK-s43Gc', 240, 240),
  'cloud.jpg': unsplash('Sebastian Herrmann', 'grey-rain-cloud-over-the-sea-Q6tWpl-46fU', 1600, 1068),
  'eaves.jpg': unsplash('一只猫的橘', 'a-view-of-the-roof-of-a-building-in-the-rain-xqPuk3ykRGk', 1600, 1068),
  'forest.jpg': unsplash('Artem', 'a-foggy-forest-path-with-tall-trees-and-stones-a2H3497tbpY', 1100, 1466),
  'gutter.jpg': unsplash('Hussan Amir', 'a-close-up-view-of-rain-falling-from-a-roof-37mo3VIO4Es', 1600, 1066),
  // Cut wide, without its colour, and the fog made as white as the page. The first page has it too: landing/hill-*.webp.
  'hill.jpg': unsplash('Paula Vermeulen', '_f2m3mEkaaU', 2000, 800),
  'leaves.jpg': unsplash('Raelle Cameron', 'green-leaves-glistening-with-water-droplets-after-rain-alIlx_mBUoE', 1100, 1650),
  'rings.jpg': unsplash('Vino Li', 'a-group-of-circles-of-raindrops-floating-on-top-of-a-body-of-water-X-pKHad6rFc', 1100, 1650),
  'road.jpg': unsplash('Gabriele Girelli', 'wet-road-reflecting-the-cloudy-sky-and-distant-mountains-iY-A-618h_4', 1600, 1068),
  'street.jpg': unsplash('Tobias Reich', 'rainy-city-street-at-night-with-glowing-signs-5IsBfiIlw_0', 1100, 1650),
  'tea.jpg': unsplash('五玄土 ORIENTO', 'a-person-pouring-tea-into-a-cup-on-a-table-cPTZp8BBMas', 1600, 1068),
  'waterfall.jpg': unsplash("Sean D'Auria", 'tall-waterfall-cascades-down-a-rocky-cliff-with-lush-greenery-445AUGBFOf4', 1600, 1068),
  'window.jpg': unsplash('Bernd Dittrich', 'rain-drops-on-a-window-with-a-cloudy-sky-in-the-background-ukrCfB8h_E8', 1600, 1200),
  'books.jpg': pexels('Suzy Hazelwood', 'three-piled-books-on-white-wooden-table-1438044', 1600, 1022),
  'cabin.jpg': pexels('Lady Seshiiria', 'wooden-house-in-forest-on-rainy-day-4452130', 1100, 1466),
  'long-table.jpg': pexels('Josh Withers', 'wedding-reception-table-set-on-grass-field-26975888', 1600, 1067),
  'noodles.jpg': pexels('Change C.C', 'noodles-with-vegetables-and-dumplings-21517330', 1600, 900),
  'pearls.jpg': pexels('Bruno Mattos', 'elegant-pearl-earrings-on-rustic-surface-30232870', 1600, 1067),
  'stairs.jpg': pexels('Zhengyang TIAN', 'evening-view-of-chongqing-apartment-buildings-35875603', 1600, 1067),
  'stew.jpg': pexels('Nano Erdozain', 'hearty-stew-in-rustic-red-pot-29253254', 1600, 1067),
  'tomatoes.jpg': pexels('Kate Amos', 'tomatoes-on-chopping-board-2718416', 1100, 1650),
  'witness.jpg': pexels('Orhan Pergel', 'cat-on-ground-19382223', 1100, 1955),
  'jade.jpg': drawn(1200, 900),
  'jade-whole.jpg': drawn(1200, 900),
  'closed.jpg': drawn(1200, 900),
  'closed-en.jpg': drawn(1200, 900),
  'receipt.jpg': drawn(900, 1125),
  'receipt-en.jpg': drawn(900, 1125),
  'report.jpg': drawn(1200, 900),
  'report-en.jpg': drawn(1200, 900),
  'packing-list.pdf': { by: 'Inkstone', url: 'https://github.com/TuuHub/inkstone', licence: 'CC0' },
  'puddle.mp4': { by: 'Relaxing Guru', url: 'https://www.pexels.com/video/rain-water-ripples-in-a-puddle-4757483/', licence: 'Pexels', size: [1280, 720] },
  'puddle.jpg': { by: 'Relaxing Guru', url: 'https://www.pexels.com/video/rain-water-ripples-in-a-puddle-4757483/', licence: 'Pexels', size: [1280, 720] },
  'rain.mp3': { by: 'joedeshon', url: 'https://freesound.org/people/joedeshon/sounds/430765/', licence: 'CC0' },
  'rain-diary.pdf': { by: 'Inkstone', url: 'https://github.com/TuuHub/inkstone', licence: 'CC0' },
  'birds.mp3': { by: 'Amy Lohrman', url: 'https://archive.org/details/birds-after-the-rain', licence: 'CC0' },
};
