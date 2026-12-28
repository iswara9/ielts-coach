import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { AuthProvider } from './lib/auth'
import { SettingsProvider } from './lib/settings'
import ComingSoon from './pages/ComingSoon'
import Home from './pages/Home'
import Practice from './pages/Practice'
import ReadingHome from './pages/ReadingHome'
import ReadingSet from './pages/ReadingSet'
import Settings from './pages/Settings'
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
              <Route path="practice/reading" element={<ReadingHome />} />
              <Route path="practice/reading/set/:id" element={<ReadingSet />} />
              <Route path="practice/writing" element={<WritingHome />} />
              <Route path="practice/writing/task/:promptId" element={<WritingTask />} />
              <Route path="practice/writing/result/:id" element={<WritingResult />} />
              <Route
                path="talk"
                element={<ComingSoon title="Talk" what="Role-play everyday situations (coffee shop, supermarket, sport shop…), plus shadowing and pronunciation drills." phase={7} />}
              />
              <Route
                path="vocabulary"
                element={<ComingSoon title="Vocabulary" what="Flashcards made from words you missed, reviewed with spaced repetition." phase={5} />}
              />
              <Route
                path="progress"
                element={<ComingSoon title="Progress" what="Your IELTS band estimate per section over time, and your weakest task types." phase={5} />}
              />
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
