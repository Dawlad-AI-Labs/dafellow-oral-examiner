import { DocProbe } from './dev/DocProbe';
import { VoiceProbe } from './dev/VoiceProbe';
import { BoardProbe } from './dev/BoardProbe';
import { InkProbe } from './dev/InkProbe';
import { Home } from './screens/Home';
import { Sessions } from './screens/Sessions';
import { useRoute } from './router';
import Teach from './screens/professor/Teach';
import Exam from './screens/professor/Exam';
import Review from './screens/professor/Review';
import Call from './screens/student/Call';
import Done from './screens/student/Done';

/** One launcher, then the journeys that exercise the engine, then the developer probes (no screens of their own). */
const ROUTES: Record<string, () => React.JSX.Element> = {
  '/prof/teach': Teach, // the professor teaches the examiner by talking; it writes the notes
  '/prof/exam': Exam, // the professor sits the exam as a student would (document, ink, shared board)
  '/prof/review': Review, // the evidence-linked evaluation the professor approves
  '/student/call': Call, // the student's call: the same engine, the student's pen
  '/student/done': Done,
  '/dev/doc': DocProbe, // the document's text map and target resolution (no keys needed)
  '/dev/ink': InkProbe, // the examiner's ink drawn through the real tools (no keys needed)
  '/dev/board': BoardProbe, // the shared board drawn through the real tool (no keys needed)
  '/dev/voice': VoiceProbe, // a real voice call driven from a script (needs a key; paid)
};

export function App() {
  const { path } = useRoute();
  if (path === '/sessions' || path.startsWith('/sessions/')) return <Sessions />;
  const Screen = ROUTES[path];
  return Screen ? <Screen key={path} /> : <Home />;
}
