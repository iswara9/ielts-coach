// Free practice without AI: shadowing sentences and minimal pairs.
// Chosen for sounds and habits that are often hard for Indonesian speakers of English:
// final consonants and -ed/-s endings, th, v/f/w, short and long vowels, word stress and linking.

export type ShadowSet = { id: string; title: string; about: string; sentences: string[] }

export const SHADOW_SETS: ShadowSet[] = [
  {
    id: 'speaking-phrases', title: 'IELTS Speaking phrases', about: 'Useful openers and linkers to sound fluent.',
    sentences: [
      "That's an interesting question. I'd have to say it depends on the situation.",
      "To be honest, I've never really thought about it before.",
      "One reason is that it saves a lot of time, especially in big cities.",
      "On the other hand, there are some drawbacks that we shouldn't ignore.",
      "If I remember correctly, it was about three years ago.",
      "What I like most about it is the atmosphere in the evenings.",
      "I suppose the main difference is that people have less free time nowadays.",
      "Let me think for a moment. I'd probably choose the second option.",
    ],
  },
  {
    id: 'endings', title: 'Final sounds: -ed and -s', about: 'Say the last sound of every word clearly.',
    sentences: [
      'She worked hard and finished the project last week.',
      'He asked for help and waited for the answers.',
      'My parents watched the news and talked about it for hours.',
      'The shops close at six, so we always rush on Fridays.',
      'It costs a lot, but the results are worth it.',
      'They visited three museums and walked around the old streets.',
    ],
  },
  {
    id: 'th', title: 'The th sounds', about: 'Put your tongue between your teeth: think, this.',
    sentences: [
      'I think the weather is better this month than the last.',
      'Thank you for the thoughtful gift on my birthday.',
      'Both of them thought the theatre was worth the money.',
      'There are three things I really like about my hometown.',
      'My brother and father gathered together on Thursday.',
    ],
  },
  {
    id: 'v-f-w', title: 'v, f and w', about: 'v: top teeth on your lip, with voice. w: round lips.',
    sentences: [
      'We visited a very lovely village in the valley.',
      'Have you ever travelled to a festival with your family?',
      'I would love to have a view of the river from my window.',
      'Every weekend we watch a few films at home.',
      'The van was full of fresh vegetables from the farm.',
    ],
  },
  {
    id: 'stress', title: 'Word stress and rhythm', about: 'Stress the right syllable: deVELopment, ecoNOMic.',
    sentences: [
      'Economic development depends on education and technology.',
      'The photographer took a photograph of the photographic exhibition.',
      'Public transport is more comfortable than it used to be.',
      'An important advantage of living in the city is the variety of opportunities.',
      'Environmental problems require international cooperation.',
    ],
  },
  {
    id: 'linking', title: 'Linking words together', about: 'Join words smoothly: "pick it up", "an apple".',
    sentences: [
      'Could you pick it up at eight o’clock in the evening?',
      'I usually get up early and have an egg for breakfast.',
      'It’s an old area of the city, full of interesting shops.',
      'Turn it off and put it away when you’ve finished.',
      'Not at all. It’s about an hour away on the bus.',
    ],
  },
]

export type PairSet = { id: string; title: string; tip: string; pairs: [string, string][] }

export const PAIR_SETS: PairSet[] = [
  { id: 'i-ee', title: 'ship / sheep', tip: 'Short /ɪ/ is quick and relaxed; long /iː/ is longer, with a smile.', pairs: [['ship', 'sheep'], ['live', 'leave'], ['fill', 'feel'], ['sit', 'seat'], ['hit', 'heat'], ['chip', 'cheap']] },
  { id: 'th-s', title: 'think / sink', tip: 'For th, put the tip of your tongue between your teeth and blow gently.', pairs: [['think', 'sink'], ['thick', 'sick'], ['thumb', 'sum'], ['path', 'pass'], ['mouth', 'mouse'], ['worth', 'worse']] },
  { id: 'th-t', title: 'three / tree', tip: 'th lets air flow over the tongue; t stops the air completely.', pairs: [['three', 'tree'], ['thin', 'tin'], ['thought', 'taught'], ['bath', 'bat'], ['both', 'boat'], ['thank', 'tank']] },
  { id: 'v-f', title: 'very / ferry', tip: 'Both use top teeth on the lower lip; v has voice (feel the buzz), f is only air.', pairs: [['very', 'ferry'], ['van', 'fan'], ['vine', 'fine'], ['view', 'few'], ['save', 'safe'], ['leave', 'leaf']] },
  { id: 'v-w', title: 'vest / west', tip: 'v: teeth touch the lip. w: no teeth, just round lips.', pairs: [['vest', 'west'], ['vine', 'wine'], ['vet', 'wet'], ['veil', 'whale'], ['verse', 'worse'], ['vary', 'wary']] },
  { id: 'r-l', title: 'right / light', tip: 'r: the tongue does not touch anything. l: the tip touches behind the top teeth.', pairs: [['right', 'light'], ['rice', 'lice'], ['road', 'load'], ['grass', 'glass'], ['pray', 'play'], ['correct', 'collect']] },
  { id: 'final', title: 'cap / cab, bat / bad', tip: 'Finish every word: the last consonant changes the meaning.', pairs: [['cap', 'cab'], ['bat', 'bad'], ['back', 'bag'], ['rope', 'robe'], ['right', 'ride'], ['price', 'prize']] },
  { id: 'a-e', title: 'bad / bed', tip: '/æ/ opens the mouth wide; /e/ is smaller.', pairs: [['bad', 'bed'], ['man', 'men'], ['sat', 'set'], ['pan', 'pen'], ['had', 'head'], ['cattle', 'kettle']] },
]

// Best scores on this device, so learners see progress without any server.
const KEY = 'ielts-coach-drills'
type Scores = Record<string, number>
export function loadScores(): Scores {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Scores
  } catch {
    return {}
  }
}
export function saveScore(id: string, score: number): Scores {
  const all = loadScores()
  if (score > (all[id] ?? -1)) all[id] = score
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* storage unavailable */
  }
  return all
}
