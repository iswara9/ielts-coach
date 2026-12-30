// Original IELTS-style Speaking questions. Built in, so starting a test costs nothing.

export type CueCard = { id: string; title: string; prompt: string; points: string[]; part3: string[] }

/** Part 1 always opens with one of these familiar-topic sets. */
export const PART1_INTRO: string[][] = [
  ['Do you work or are you a student?', 'What do you like most about your job or your studies?', 'Is there anything you would like to change about it?'],
  ['Where do you live at the moment?', 'What do you like about the area where you live?', 'Do you think you will still live there in five years?'],
]

export const PART1_TOPICS: { topic: string; questions: string[] }[] = [
  { topic: 'Free time', questions: ['What do you like to do in your free time?', 'Do you prefer spending free time alone or with other people?', 'Did you have more free time when you were a child?', 'Is there a new hobby you would like to try?'] },
  { topic: 'Reading', questions: ['Do you enjoy reading?', 'What kind of things do you usually read?', 'Do you prefer reading on paper or on a screen?', 'Did your parents read to you when you were young?'] },
  { topic: 'Music', questions: ['How often do you listen to music?', 'What kind of music do you like?', 'Have you ever learned to play an instrument?', 'Do you think music is important for children?'] },
  { topic: 'Weather', questions: ['What is the weather usually like where you live?', 'What is your favourite kind of weather?', 'Does the weather ever change your plans?', 'Would you like to live somewhere with a different climate?'] },
  { topic: 'Food', questions: ['What kind of food do you like?', 'Do you often cook at home?', 'Is there any food you did not like as a child but like now?', 'Do you prefer eating at home or in restaurants?'] },
  { topic: 'Technology', questions: ['How often do you use your phone?', 'What do you mainly use the internet for?', 'Is there an app you could not live without?', 'Do you think people spend too much time on their phones?'] },
  { topic: 'Sport', questions: ['Do you play any sports?', 'Which sports are popular in your country?', 'Did you do much sport at school?', 'Do you prefer watching sport or playing it?'] },
  { topic: 'Mornings', questions: ['Are you a morning person?', 'What do you usually do in the morning?', 'Has your morning routine changed over the years?', 'What would your perfect morning be like?'] },
]

export const CUE_CARDS: CueCard[] = [
  { id: 'place', title: 'A place you would like to visit again', prompt: 'Describe a place you have visited that you would like to go back to.', points: ['where it is', 'when you went there and who with', 'what you did there', 'and explain why you would like to go back'], part3: ['Why do you think people enjoy travelling to historical places?', 'How has tourism changed in your country in recent years?', 'Do you think tourism always benefits local people?', 'Should famous sites limit the number of visitors?', 'How might people travel differently in the future?'] },
  { id: 'skill', title: 'A skill you learned', prompt: 'Describe a useful skill you learned outside school.', points: ['what the skill is', 'how you learned it', 'how long it took', 'and explain why it is useful to you'], part3: ['What skills do young people need for work today?', 'Is it better to learn from a teacher or teach yourself?', 'Why do some adults stop learning new things?', 'Should schools teach more practical skills?', 'How will technology change the way people learn?'] },
  { id: 'person', title: 'A person who helped you', prompt: 'Describe a person who has helped you to achieve something.', points: ['who this person is', 'what you wanted to achieve', 'how they helped you', 'and explain how you felt about their help'], part3: ['Who do young people usually go to for advice?', 'Is it good to ask for help, or better to be independent?', 'What makes someone a good mentor?', 'Do people help their neighbours less than in the past?', 'Should companies encourage employees to volunteer?'] },
  { id: 'object', title: 'Something you own that is important', prompt: 'Describe an object that is important to you.', points: ['what it is', 'how you got it', 'how often you use it', 'and explain why it is important to you'], part3: ['Why do people keep things they no longer use?', 'Do people buy too many things nowadays?', 'How has advertising changed the way people shop?', 'Are expensive products always better?', 'How can people be encouraged to repair things instead of replacing them?'] },
  { id: 'event', title: 'A celebration you enjoyed', prompt: 'Describe a celebration or special event you enjoyed.', points: ['what the event was', 'when and where it happened', 'who was there', 'and explain why you enjoyed it'], part3: ['Why are traditional celebrations important?', 'How have weddings or festivals changed in your country?', 'Do people spend too much money on celebrations?', 'Should national holidays be days off for everyone?', 'Are global celebrations replacing local ones?'] },
  { id: 'book', title: 'A book or film that made an impression', prompt: 'Describe a book or film that made a strong impression on you.', points: ['what it was', 'when you read or watched it', 'what it was about', 'and explain why it made an impression on you'], part3: ['Why do some people prefer films to books?', 'Should children be encouraged to read more?', 'How do films influence the way young people behave?', 'Will printed books disappear in the future?', 'Why are stories important in every culture?'] },
  { id: 'change', title: 'A change you made in your life', prompt: 'Describe a positive change you made in your life.', points: ['what the change was', 'when you made it', 'why you decided to make it', 'and explain how it has affected your life'], part3: ['Why do many people find change difficult?', 'Are young people more willing to change than older people?', 'What changes would most improve people’s health?', 'Should governments try to change people’s habits?', 'How has working life changed in the last twenty years?'] },
  { id: 'journey', title: 'A long journey', prompt: 'Describe a long journey you went on.', points: ['where you went', 'how you travelled', 'who you went with', 'and explain how you felt about the journey'], part3: ['What are the advantages of travelling by train?', 'How can cities reduce traffic?', 'Will people travel less in the future because of the environment?', 'Is it better to travel alone or with others?', 'How does travel change the way people think?'] },
]

export type Mode = 'part1' | 'part2' | 'part3' | 'full'
export type PlannedQuestion = { part: 1 | 2 | 3; question: string }
export type Plan = { mode: Mode; topic: string; cue: CueCard | null; questions: PlannedQuestion[] }

const pickOne = <T,>(list: T[], rnd: () => number) => list[Math.floor(rnd() * list.length)]

export function planTest(mode: Mode, rnd: () => number = Math.random): Plan {
  const p1 = () => {
    const intro = pickOne(PART1_INTRO, rnd)
    const topic = pickOne(PART1_TOPICS, rnd)
    return { topic: topic.topic, qs: [...intro, ...topic.questions].map((question) => ({ part: 1 as const, question })) }
  }
  const cue = pickOne(CUE_CARDS, rnd)
  const p2 = [{ part: 2 as const, question: cue.prompt }]
  const p3 = cue.part3.map((question) => ({ part: 3 as const, question }))
  if (mode === 'part1') {
    const { topic, qs } = p1()
    return { mode, topic, cue: null, questions: qs }
  }
  if (mode === 'part2') return { mode, topic: cue.title, cue, questions: p2 }
  if (mode === 'part3') return { mode, topic: cue.title, cue, questions: p3 }
  const { topic, qs } = p1()
  return { mode, topic: `${topic} · ${cue.title}`, cue, questions: [...qs, ...p2, ...p3] }
}

/** How long each answer may last before it stops by itself, in seconds. */
export const ANSWER_LIMIT: Record<1 | 2 | 3, number> = { 1: 45, 2: 120, 3: 75 }
export const PREP_SECONDS = 60

export const cueText = (c: CueCard) => `${c.prompt}\nYou should say:\n${c.points.map((p) => `- ${p}`).join('\n')}`
