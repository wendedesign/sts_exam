// Koodii kana exam.html keessatti function gaaffii fe'u irratti (yookaan jalqaba irratti) dabali:
async function getExamQuestions() {
  const KEY = 'offline_exam_bank_v1';
  const stored = JSON.parse(localStorage.getItem(KEY) || '{}');
  if (Array.isArray(stored.questions) && stored.questions.length > 0) {
    return stored.questions;
  }
  try {
    const res = await fetch('./question.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        stored.questions = data;
        localStorage.setItem(KEY, JSON.stringify(stored));
        return data;
      }
    }
  } catch (e) {
    console.warn('question.json offline/fetch fallback:', e);
  }
  return [];
}
