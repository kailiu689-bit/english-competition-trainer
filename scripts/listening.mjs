import { bank } from '../src/bank.ts';
const rows = [{audio:'sample',script:'Welcome to English practice. If you can hear this, you are ready to begin.'},...bank.filter(q=>q.audio)];
const words = new Set(bank.flatMap(q=>q.pronunciation ? [q.pronunciation] : q.mode === 'spelling' ? [q.correct] : []));
rows.push(...[...words].map(word=>({audio:'word-'+word,script:word+'.'})));
process.stdout.write(JSON.stringify(rows.map(q=>[q.audio,q.script])));
