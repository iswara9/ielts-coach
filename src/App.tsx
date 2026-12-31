import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { AuthProvider } from './lib/auth'
import { SettingsProvider } from './lib/settings'
import Costs from './pages/Costs'
import Home from './pages/Home'
import ListeningHome from './pages/ListeningHome'
import ListeningPart from './pages/ListeningPart'
import MockHome from './pages/MockHome'
import MockTest from './pages/MockTest'
import Practice from './pages/Practice'
import Progress from './pages/Progress'
import ReadingHome from './pages/ReadingHome'
import ReadingSet from './pages/ReadingSet'
import Settings from './pages/Settings'
import Shadowing from './pages/Shadowing'
import Sounds from './pages/Sounds'
import SpeakingHome from './pages/SpeakingHome'
import SpeakingResult from './pages/SpeakingResult'
import SpeakingTest from './pages/SpeakingTest'
import Talk from './pages/Talk'
import TalkRole from './pages/TalkRole'
import Vocabulary from './pages/Vocabulary'
import QuizHome, { QuizRun } from './pages/VocabQuiz'
import SignIn from './pages/SignIn'
import Welcome from './pages/Welcome'
import WritingHome from './pages/WritingHome'
import WritingResult from './pages/WritingResult'
import WritingTask from './pages/WritingTask'

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="welcome" element={<Welcome />} />
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="practice" element={<Practice />} />
              <Route path="practice/mock" element={<MockHome />} />
              <Route path="practice/mock/:id" element={<MockTest />} />
              <Route path="practice/listening" element={<ListeningHome />} />
              <Route path="practice/listening/part/:id" element={<ListeningPart />} />
              <Route path="practice/reading" element={<ReadingHome />} />
              <Route path="practice/reading/set/:id" element={<ReadingSet />} />
              <Route path="practice/speaking" element={<SpeakingHome />} />
              <Route path="practice/speaking/test" element={<SpeakingTest />} />
              <Route path="practice/speaking/result/:id" element={<SpeakingResult />} />
              <Route path="practice/writing" element={<WritingHome />} />
              <Route path="practice/writing/task/:promptId" element={<WritingTask />} />
              <Route path="practice/writing/result/:id" element={<WritingResult />} />
              <Route path="talk" element={<Talk />} />
              <Route path="talk/role/:scenario" element={<TalkRole />} />
              <Route path="talk/shadowing" element={<Shadowing />} />
              <Route path="talk/sounds" element={<Sounds />} />
              <Route path="vocabulary" element={<Vocabulary />} />
              <Route path="vocabulary/quiz" element={<QuizHome />} />
              <Route path="vocabulary/quiz/:id" element={<QuizRun />} />
              <Route path="progress" element={<Progress />} />
              <Route path="progress/costs" element={<Costs />} />
              <Route path="settings" element={<Settings />} />
              <Route path="sign-in" element={<SignIn />} />
              <Route path="*" element={<p className="text-muted">Page not found.</p>} />
            </Route>
          </Routes>
        </BrowserRouter>
      </SettingsProvider>
    </AuthProvider>
  )
}
