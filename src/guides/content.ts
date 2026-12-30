/** Text is a paragraph, text after "## " is a heading, and a list is numbered steps. */
type Block = string | string[]
export type Article = {
  slug: string
  title: string
  date: string
  body: Block[]
  faq?: [question: string, answer: string][]
}
export type Series = { title: string; parts: Article[] }
export type Post = Article & { category: string; image: string; summary: string }

const date = '2026-12-27'
export const series: Series[] = [
  {
    title: 'Start Here',
    parts: [
      {
        slug: 'first-novel',
        title: 'Create Your First Novel',
        date,
        body: [
          'Everything you write in CrosSTales belongs to a novel. It holds the chapters, the cast, the notes and the cover, so you only have to look in one place.',
          '## Add a novel',
          [
            'Open Novels in the top bar.',
            'Choose the plus button.',
            'Type a title. The genre, synopsis and cover can wait.',
            'Save, then select the cover to open its chapters.',
          ],
          '## Bring in something you already wrote',
          'Choose Import on the Novels page. It accepts plain text, Markdown and CrosSTales bundles. You can select several files at once.',
          '## Look after your shelf',
          'The menu on each novel lets you edit its details, duplicate it, share it with a friend or delete it. Use the genre list and the search box when the shelf gets long.',
        ],
        faq: [
          [
            'I deleted a novel by mistake. Is it gone?',
            'Not right away. Open the Lost Library from the bottom of the Novels page to see what can still be restored and for how long.',
          ],
          [
            'How many novels can I have?',
            'The Wanderer edition keeps three. Usage & Plan in your profile shows how many you have left.',
          ],
        ],
      },
      {
        slug: 'chapters-and-volumes',
        title: 'Organize Chapters and Volumes',
        date,
        body: [
          'The Chapters page is the outline of your book. You can plan every chapter there before you write a word, or add them one at a time as you go.',
          '## Add chapters',
          [
            'Choose New chapter and give it a title.',
            'Write a line or two in the description about what happens.',
            'Pick a status, from Pending to Final.',
            'Choose a volume if your story is split into parts. Manage volumes creates and renames them.',
          ],
          'Add sub-chapter puts a smaller section under a chapter. An interlude sits between chapters and does not take a number.',
          '## Pick a view',
          'Cards shows each chapter with its description. Kanban sorts chapters by status, so you can see what still needs a draft. Board shows how chapters and sub-chapters fit together.',
          '## Find one chapter in a long book',
          'Filter by volume or status, or search. Search can look in the chapter name, a character, a scene or a story detail.',
        ],
        faq: [
          [
            'Where do deleted chapters go?',
            'They move to the recycle bin on the same page. Restore them there, or delete them forever.',
          ],
        ],
      },
      {
        slug: 'editor',
        title: 'Write in the Editor',
        date,
        body: [
          'Open any chapter to start writing. Your words save as you type, and the note above the page tells you when the latest change is safe.',
          '## Settle in',
          [
            'Set the font, text size and alignment from the toolbar. These only change how the editor looks to you.',
            'Choose Focus to hide everything except the page.',
            'Use the chapter list at the side to move to another chapter without leaving the editor.',
          ],
          '## Find a better word',
          'Choose Words in the toolbar. Select or type any word to see its meaning, how common it is and words related to it. You can also open a list of feelings, novel words and swaps for plain words like “said”. Replace puts the new word in your sentence, and Ctrl+Z takes it back.',
          'Stuck on a first line? Open Sentences and insert a pattern such as “The scent of ___ and ___ hung over ___.” The first blank is selected, so you can type over it or pick a word from the lists.',
          'The star keeps a word in My words, which follows you into every novel. There you can also add your own words with a meaning in any language, or paste a page you admire and see its harder words explained.',
          'The Check tab points out likely mistakes, repeated words and long sentences. It reads one scene at a time if your chapter has scenes. Nothing changes until you choose Fix.',
          '## Keep a copy before a big change',
          'Choose History, then Save a snapshot. CrosSTales keeps up to ten snapshots of a chapter, and you can restore any of them.',
          '## Watch the session timer',
          'The small timer starts when you begin typing. It counts active minutes and typed words, and pauses when you stop for a while. Select it to see your recent sessions.',
        ],
        faq: [
          [
            'What happens if I have the same novel open twice?',
            'CrosSTales will not overwrite one copy with the other. It tells you there is a conflict and offers your draft as a download, so nothing is lost.',
          ],
        ],
      },
    ],
  },
  {
    title: 'Plan Your Story',
    parts: [
      {
        slug: 'scenes',
        title: 'Break a Chapter into Scenes',
        date,
        body: [
          'A long chapter is easier to fix when you can see its pieces. Scenes give each piece its own title, summary and point of view.',
          '## Turn text into scenes',
          [
            'Open the chapter and place the cursor where a scene should end.',
            'Choose Insert scene break.',
            'Repeat for the other breaks, then choose Split at scene breaks.',
          ],
          'If the chapter is still empty, choose Make a scene and add more as you need them.',
          '## Fill in the details that help you',
          'Open Scene details to note the location, the point of view, what the character wants and how the scene ends. Leave out anything you do not use.',
          '## Rearrange',
          'Move a scene up or down, merge it into another one, or merge everything back into a plain chapter. Your text stays the same.',
        ],
      },
      {
        slug: 'notes',
        title: 'Keep Notes You Can Find Again',
        date,
        body: [
          'There are two places for notes. Notes inside a novel hold plot points and research for that book. Global Notes holds everything else, including ideas that do not have a book yet.',
          '## Write a global note',
          [
            'Open Notes in the top bar and choose Create New.',
            'Add a title and the text. The toolbar covers headings, lists and highlights.',
            'Set a priority, add tags, and link a novel if the idea belongs to one.',
            'Pin the note if you want it to stay at the top.',
          ],
          '## Work through them',
          'Click the status on a card to move it from To Do to In Progress to Done. The filter at the top can show one novel, or only the notes that are not linked to any.',
        ],
      },
      {
        slug: 'moodboard',
        title: 'Lay Out Ideas on a Moodboard',
        date,
        body: [
          'A moodboard is an open canvas for pictures, quotes and loose plans. Each novel can have more than one.',
          '## Start a board',
          [
            'Open your novel and choose Moodboard.',
            'Choose Create New and name the board after the question you want to answer, such as "How does the magic work?"',
            'Add sticky notes, text, shapes or images from the toolbar.',
            'Bring in characters, notes and chapters from the same novel.',
            'Draw a line between two cards and give the line a label.',
          ],
          '## Move around quickly',
          'Hold Space to pan and press Ctrl+0 to fit the whole board on screen. The toolbar lists the other shortcuts.',
        ],
      },
    ],
  },
  {
    title: 'Build Your Cast',
    parts: [
      {
        slug: 'characters',
        title: 'Create Your Characters',
        date,
        body: [
          'A short profile saves you from searching old chapters for an eye color or a sister’s name.',
          '## Add a character',
          [
            'Open your novel and choose Characters.',
            'Choose New character.',
            'Enter a name and a role, such as "The rival".',
            'Use the profile for what they want, what they hide and the details you keep forgetting.',
          ],
          '## Use the cast while you write',
          'A scene can name one of your characters as its point of view. You can then search Chapters by character to see where they appear.',
        ],
      },
      {
        slug: 'relationships',
        title: 'Map Their Relationships',
        date,
        body: [
          'The relationship map shows who is tied to whom. It is a quick way to spot a character nobody in the story cares about.',
          '## Connect two characters',
          [
            'Add at least two characters first.',
            'Open Relationships and add a connection.',
            'Choose both people and describe the tie in a few words, such as "Owes her money".',
          ],
          'Select a character on the map to highlight only their connections.',
          '## Read the map',
          'Look for a character with a single line. They may need a stronger reason to be in the story, or they may be ready to merge with someone else.',
        ],
      },
    ],
  },
  {
    title: 'Make It a Book',
    parts: [
      {
        slug: 'designer',
        title: 'Design a Print Edition',
        date,
        body: [
          'The Book Designer lays your novel out as pages. A design is separate from the manuscript, so you can make several editions of one book.',
          '## Make a design',
          [
            'Open Designer in the top bar and choose Create New.',
            'Select the novel, then the chapters to include and their order.',
            'Choose a page size and a body font.',
            'Add your author name and a dedication.',
            'Save, then use Print / PDF to get the finished pages.',
          ],
          '## Change your mind later',
          'Open the design again to edit any of these choices. New text in your chapters shows up the next time you open it.',
        ],
      },
      {
        slug: 'export',
        title: 'Export Your Novel',
        date,
        body: [
          'Use the download button on a novel in your library. Choose what to include first, then the format.',
          '## Which format to choose',
          'Choose the CrosSTales bundle for a backup. It keeps your chapters, characters and notes together, and you can import it again.',
          'Choose E-Reader for a file that opens in most reading apps. Choose Word Document when an editor wants to comment on the text. Choose Manuscript PDF to print.',
          'Plain Text and Markdown are small files that open anywhere, without your formatting or images.',
          '## A good habit',
          'Save a bundle whenever you finish a draft, and keep it somewhere other than this computer.',
        ],
      },
    ],
  },
  {
    title: 'Track Your Progress',
    parts: [
      {
        slug: 'goals',
        title: 'Set Goals You Can Keep',
        date,
        body: [
          'Open Progress in the top bar, then Goals. Your daily and monthly word targets are already there, and they are the same ones you see on Home.',
          '## Add a goal',
          [
            'Choose New Goal.',
            'Pick a daily, weekly or project goal.',
            'Use one of the suggested targets, drag the slider or type your own number.',
            'For a project goal, choose the novel. Add a deadline if you have one.',
          ],
          '## Read the pace tag',
          'A goal with a deadline shows whether you are ahead, on track or behind, and how much to write each day to finish on time.',
        ],
        faq: [
          [
            'Does missing a goal end my streak?',
            'No. A day counts towards your streak once you have typed 50 words, whatever your goal is.',
          ],
        ],
      },
      {
        slug: 'sessions-and-streaks',
        title: 'Understand Sessions and Streaks',
        date,
        body: [
          'CrosSTales counts the words you type and the minutes you are active. Pasted text is kept apart, so importing an old draft does not look like a very good day.',
          '## Look back at your sessions',
          'Open Progress, then Sessions. Each row shows when you wrote, for how long and how many words you added. Filter by novel or by date.',
          '## Pause a streak',
          'Going away? In Writing goals on Home you can plan a pause of up to seven days, once every three months. Your streak waits for you.',
          '## Change the rules',
          'Preferences in your profile lets you count pasted words, subtract the words you delete, hide the timer or turn tracking off.',
        ],
        faq: [
          [
            'Why is a session missing?',
            'Sessions under a minute and under ten words are hidden unless you change that in Preferences. The Wanderer edition opens the last seven days.',
          ],
        ],
      },
    ],
  },
]

export const posts: Post[] = [
  {
    slug: 'progress-is-here',
    title: 'Progress Has Its Own Page',
    category: 'What’s new',
    image: '/art/writing-desk.webp',
    summary:
      'Goals, writing sessions and your longer trends now live together, one click from any page.',
    date,
    body: [
      'Until now, your word count and streak lived in small cards on Home. They still do, but there is now a full page behind them.',
      '## What you will find',
      'Overview shows today, your streak, your level and how far each manuscript has come. Goals adds daily time, weekly and project targets to the two word goals you already had.',
      'Sessions keeps a row for each time you sit down to write. It starts with the first session after this update, because earlier ones were never recorded.',
      'Analytics looks for patterns, such as the day and the hour when most of your words arrive. It is part of the Storyteller and Legend editions.',
      '## What is stored',
      'For each session, CrosSTales stores the novel, the start time, the active minutes and the word count. It does not store what you typed. You can turn tracking off in Preferences.',
    ],
  },
  {
    slug: 'finish-a-chapter',
    title: 'Stop in the Middle of a Sentence',
    category: 'Writing habits',
    image: '/art/manuscript.png',
    summary:
      'The hardest part of a session is often the first line. Leave yourself an easy one.',
    date,
    body: [
      'Many writers stop when they reach the end of a chapter. It feels tidy, but it means the next session opens on a blank page.',
      '## Leave a loose thread',
      'Try stopping while you still know what comes next. Leave the sentence unfinished, or type three words about the next moment. Tomorrow you only have to finish a thought you already had.',
      '## Make starting smaller',
      'If you still avoid the page, shrink the task. Ten minutes is enough to read your last paragraph, finish the loose line and add two more. Often you will keep going. If you do not, you still wrote today.',
      '## Try it this week',
      'For the next five sessions, end mid-scene and write a one-line note about what happens next. Then compare how long it takes you to start.',
    ],
  },
  {
    slug: 'characters-who-want',
    title: 'Give Every Character Something to Want',
    category: 'Characters',
    image: '/art/character-portrait.webp',
    summary:
      'A scene comes alive when two people in it want different things, even small ones.',
    date,
    body: [
      'A flat scene often has the same problem. Everyone in the room agrees, or one of them is only there to ask questions.',
      '## Ask one question',
      'Before you write a scene, ask what each person wants in the next ten minutes. It does not have to be grand. One wants to leave. One wants an apology. One wants nobody to notice the broken vase.',
      '## Let the wants collide',
      'Now the talk has pressure under it. The person who wants to leave gives short answers. The one who wants an apology keeps circling back. You can show all of that without explaining it.',
      '## Test an old scene',
      'Pick a chapter you are unsure about and write one line for each character: what they want here. If two lines are the same, change one. If a line is blank, that person may not belong in the scene.',
    ],
  },
]

/** At 200 words a minute, and never less than one. */
export const minutes = ({ body, faq = [] }: Article) =>
  Math.max(
    1,
    Math.round([...body.flat(), ...faq.flat()].join(' ').split(/\s+/).length / 200),
  )
