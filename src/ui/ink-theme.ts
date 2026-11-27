// Ink colours and hands: light (the professor's trial) and dark (the student's exam).
export type InkTheme = { examiner: string; you: string; hand: string; handWeight: number; highlight: string; youLabel: string; examinerLabel: string };

export const lightInk: InkTheme = { examiner: '#1A1916', you: '#4F6B78', hand: "'Gochi Hand', system-ui, sans-serif", handWeight: 400, highlight: 'rgba(246, 214, 92, 0.42)', youLabel: '#4F6B78', examinerLabel: '#1A1916' };
export const darkInk: InkTheme = { examiner: '#2C6B57', you: '#D64B3B', hand: 'Caveat, system-ui, sans-serif', handWeight: 700, highlight: 'rgba(246, 214, 92, 0.45)', youLabel: '#D64B3B', examinerLabel: '#2C6B57' };

export const TONE_FILL: Record<string, string> = { plain: '#EEEBE3', warm: '#F6EBD8', cool: '#E3EAEE', good: '#E3EEE5', grey: '#EEEBE3' };
export const BOX_STROKE = '#3A3732';
