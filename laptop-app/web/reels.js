// SAMPLE DATA. Every reel and account here is made up, to show the design.
// The real list will come from the PC later, in this same shape:
//   what  - "What it is"        why  - "What it's for"
//   said  - the reel's own words, when they are not English
//   find  - other words to search by      url - the reel's link
//   gone  - true when Instagram no longer shows it

export const GROUPS = {
  food: 'Food',
  places: 'Places',
  fix: 'Fix it',
  move: 'Move',
  words: 'Words',
  gifts: 'Gifts',
  phone: 'Phone tips',
  study: 'Study',
};

const reel = (id, group, title, what, why, by, saved, find = '', more = {}) =>
  ({ id, group, title, what, why, by, saved, find, ...more });

export const REELS = [
  reel('pasta', 'food', 'One-pan garlic pasta', '15-minute pasta recipe, 5 ingredients', "A quick dinner when you're tired", '@examplecook', '3 May 2024', 'noodles easy cooking'),
  reel('chickpeas', 'food', 'Crispy oven chickpeas', 'Snack recipe with one tin of chickpeas', 'Something crunchy for movie night', '@examplecook', '9 June 2024', 'spicy cooking'),
  reel('daal', 'food', 'Smoky daal at home', 'Lentil recipe with a hot-oil finish', 'Feeding the whole family for little money', '@examplekitchen', '27 January 2025', 'urdu lentils dal dinner cooking', { said: 'گھر کی دال' }),
  reel('labneh', 'food', 'Labneh from plain yogurt', 'Two-ingredient soft cheese, left overnight', 'Breakfast that is ready when you wake up', '@examplekitchen', '6 April 2025', 'arabic cheese cooking', { said: 'لبنة منزلية' }),
  reel('lahore', 'places', 'Lahore old city food walk', 'Six food stalls to visit, in order', 'Planning an evening out', '@examplewalks', '2 March 2025', 'urdu street travel pakistan', { said: 'لاہور کی گلیاں' }),
  reel('lake', 'places', 'Sunrise camp by a lake', 'What to pack for one night outside', 'A cheap weekend away', '@examplecamps', '21 August 2024', 'tent travel morning'),
  reel('train', 'places', 'Long train ride checklist', 'Eight small things for an overnight train', 'Packing the night before a trip', '@examplecamps', '30 September 2024', 'travel bag'),
  reel('tap', 'fix', 'Fix a dripping tap', 'How to change a worn tap washer', 'Stopping a leak without a plumber', '@examplefixer', '18 January 2025', 'leaking water sink kitchen'),
  reel('hole', 'fix', 'Fill a hole in the wall', 'Filling, sanding and painting in one hour', 'Moving out and getting your deposit back', '@examplefixer', '4 February 2025', 'paint nail'),
  reel('zip', 'fix', 'Rescue a stuck zip', 'Three ways to free a jacket zip', 'Saving a coat you would throw away', '@examplemender', '12 November 2024', 'clothes bag jacket', { gone: true }),
  reel('back', 'move', 'Ten-minute back stretch', 'Five slow stretches on the floor', 'A stiff back after sitting all day', '@examplecoach', '11 July 2024', 'pain exercise desk'),
  reel('stairs', 'move', 'Workout on one stair', 'Four leg exercises, no equipment', 'Exercising in a small flat', '@examplecoach', '19 October 2024', 'gym legs'),
  reel('feelings', 'words', 'Arabic words for feelings', 'Eight words and how to say them', 'Saying more than "I am fine"', '@exampleteacher', '5 April 2025', 'learn language', { said: 'كلمات للمشاعر' }),
  reel('ghazal', 'words', 'One couplet, explained', 'A line of Urdu poetry, word by word', 'Understanding poems you grew up hearing', '@examplepoet', '14 February 2025', 'ghazal poetry learn', { said: 'ایک شعر کی تشریح' }),
  reel('scarf', 'gifts', 'Wrap a gift with a scarf', 'Folding method with no tape or paper', 'A last-minute present', '@examplefolds', '14 December 2024', 'birthday knot cloth'),
  reel('card', 'gifts', 'Pop-up birthday card', 'Paper card with one cut and two folds', 'Making something with the children', '@examplefolds', '8 March 2025', 'kids craft'),
  reel('storage', 'phone', 'Clear a full phone', 'Where big hidden files build up', 'When the camera says storage is full', '@exampletips', '23 May 2025', 'space photos delete'),
  reel('scan', 'phone', 'Scan papers with your phone', 'Using the scanner already on your phone', 'Sending a form without a printer', '@exampletips', '1 June 2025', 'document pdf'),
  reel('recall', 'study', 'Remember what you read', 'Close the book and write what you recall', 'Exams that are two weeks away', '@examplestudy', '10 May 2025', 'learn memory school'),
  reel('timer', 'study', 'Start when you feel stuck', 'A five-minute timer trick', 'Getting going on a boring task', '@examplestudy', '17 May 2025', 'focus adhd work'),
];
