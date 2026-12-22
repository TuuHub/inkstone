// What the demo shows and lets hear, and whose it is. Everything here may be
// passed on: see each licence before adding to it.

export interface Credit { by: string; url: string; licence: 'Unsplash' | 'Pexels' | 'CC0'; size?: [width: number, height: number] }

const unsplash = (by: string, photo: string, ...size: [number, number]): Credit => ({ by, url: `https://unsplash.com/photos/${photo}`, licence: 'Unsplash', size });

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
  'leaves.jpg': unsplash('Raelle Cameron', 'green-leaves-glistening-with-water-droplets-after-rain-alIlx_mBUoE', 1100, 1650),
  'rings.jpg': unsplash('Vino Li', 'a-group-of-circles-of-raindrops-floating-on-top-of-a-body-of-water-X-pKHad6rFc', 1100, 1650),
  'road.jpg': unsplash('Gabriele Girelli', 'wet-road-reflecting-the-cloudy-sky-and-distant-mountains-iY-A-618h_4', 1600, 1068),
  'street.jpg': unsplash('Tobias Reich', 'rainy-city-street-at-night-with-glowing-signs-5IsBfiIlw_0', 1100, 1650),
  'tea.jpg': unsplash('五玄土 ORIENTO', 'a-person-pouring-tea-into-a-cup-on-a-table-cPTZp8BBMas', 1600, 1068),
  'waterfall.jpg': unsplash("Sean D'Auria", 'tall-waterfall-cascades-down-a-rocky-cliff-with-lush-greenery-445AUGBFOf4', 1600, 1068),
  'window.jpg': unsplash('Bernd Dittrich', 'rain-drops-on-a-window-with-a-cloudy-sky-in-the-background-ukrCfB8h_E8', 1600, 1200),
  'puddle.mp4': { by: 'Relaxing Guru', url: 'https://www.pexels.com/video/rain-water-ripples-in-a-puddle-4757483/', licence: 'Pexels', size: [1280, 720] },
  'puddle.jpg': { by: 'Relaxing Guru', url: 'https://www.pexels.com/video/rain-water-ripples-in-a-puddle-4757483/', licence: 'Pexels', size: [1280, 720] },
  'rain.mp3': { by: 'joedeshon', url: 'https://freesound.org/people/joedeshon/sounds/430765/', licence: 'CC0' },
  'rain-diary.pdf': { by: 'Inkstone', url: 'https://github.com/TuuHub/inkstone', licence: 'CC0' },
  'birds.mp3': { by: 'Amy Lohrman', url: 'https://archive.org/details/birds-after-the-rain', licence: 'CC0' },
};
