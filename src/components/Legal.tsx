import { HOSTED } from '../keys.ts'
// DRAFT notices written from what this app really does. They are not legal advice: have a lawyer review them before a public launch.
export default function Legal() {
  return (
    <div className="shell"><main className="wrap" aria-labelledby="priv-h">
      <p><a href="#/" onClick={() => { location.hash = '' }}>Back to the app</a></p>
      <h1 id="priv-h">Privacy and terms (draft)</h1>
      <p className="muted small">Draft, not legal advice, to be reviewed by a lawyer before a public release. It describes what this version does today.</p>

      <h2>Who can use it</h2>
      <p>People aged 13 or older. If you learn that someone under 13 is using it, delete the data from Settings and stop.</p>

      <h2>What is stored, and where</h2>
      <p>Your courses, notes, answers and progress are stored in this browser (IndexedDB) and, when you run it on your own computer, copied to the data folder there. The text of files you upload is stored in this browser only and is not part of a backup. There is no account. "Erase all my data" in Settings removes all of this from the browser, including your name and the text of your files, and from the data folder, including its backups, the courses you share on your network, the list of calls and saved search results. If a part cannot be erased, it says so. These stay: the answer keys of past questions, daily usage counts, settings for guests, paired devices and your AI keys in files on the computer, and backups you saved elsewhere.</p>

      <h2>What leaves your device</h2>
      <ul>
        <li>Topic text, pasted or opened material, your answers, your questions and concept titles go to this app's server and from there to the AI provider whose key is set: Google Gemini, OpenRouter, NVIDIA, Groq, or "another provider", which is any web address you type in Settings (for example Anthropic, Mistral, xAI or Together). This is to write lessons and check answers. If you switch on the second check of questions, the new questions, their options and the lesson text are sent once more. If you saved keys for more than one provider and the first one fails, the same text goes to the next one. That provider's own terms apply, and some free plans let the provider use the text. Do not enter personal details.</li>
        <li>If you upload course files, the plan is made from an outline of their text, or from the text of your module. A lesson request then also carries the file name and up to two extracts of at most 700 characters.</li>
        <li>While the Settings switch "Link new lessons to what I already learned" is on (it is on by default), a new lesson request also carries the names and short results (formulas, definitions, assumptions) of your earlier lessons, so the provider does not repeat them. Turn it off and these notes are left out.</li>
        <li>Re-planning a course sends the titles and a passed, started or new status of your earlier lessons (never your answers or notes) to your chosen AI provider, and a re-plan can take 1 to 3 model requests.</li>
        <li>If you add a Tavily, Brave Search or Exa key, a short search phrase made from your topic goes to that service.</li>
        <li>A search phrase made from a lesson's concept and course goes to the open lesson-source services OpenStax, Open Textbook Library, DOAB, OAPEN, Wikibooks, arXiv, DOAJ, Europe PMC and Open Library, and to CORE, Springer Nature and Semantic Scholar if a key for them is set. This is to find open books and papers to base the lesson on.</li>
        <li>If you link a course to its syllabus and have a search key, the course name, code, institution and level go to your search service to list candidate pages. Nothing is read until you tick a page.</li>
        <li>Concept names, DOIs and paper titles go to Wikipedia, Wikimedia Commons, OpenAlex and Crossref to find reading, images and citation details. Your browser loads pictures from upload.wikimedia.org. Pages you open in the reader are fetched from the site you choose.</li>
        <li>Google sign-in and Drive backup: the code is built but is not configured in this copy. If an owner sets a Google client ID, your backup goes to a hidden app folder in your own Google Drive.</li>
        <li>Your keys go only to the service they belong to. Apart from the short notes above, and courses you share on your own network with your first name, your courses, notes, progress and name are not sent anywhere. {HOSTED ? 'The list of AI calls is not available in this mode.' : '"What was sent" in Settings lists the last 500 AI and web search calls: when, which service, how much, and the kind of content. It does not list the lookups at the open source services above.'}</li>
        <li>The app has no accounts, no analytics, no ads and no trackers.</li>
      </ul>

      <h2>About the AI</h2>
      <p>Lessons are written by an AI model as a draft. They are not checked by a teacher and may contain mistakes. Check anything important against your textbook. Numbers in drills are computed by the app, and answers are checked on the server.</p>

      <h2>Reading sources</h2>
      <p>Wikipedia text is shown as short excerpts with a link to the page, under its CC BY-SA licence. Research papers come from OpenAlex with links to the publisher. Open textbooks and papers come from the services named above and keep their own licences, which are shown on each source. Some are non-commercial only.</p>

      <h2>Your keys</h2>
      <p>On your own computer, API keys you add are saved in a file on the computer that runs the server and are not sent to the browser. In hosted mode, keys stay in your browser and are sent as request headers with your own requests; the server keeps none.</p>

      <h2>Contact</h2>
      <p>Open an issue at https://github.com/mettanaveen/learnos/issues. For security problems use "Report a vulnerability" on the same repository.</p>
    </main></div>
  )
}
