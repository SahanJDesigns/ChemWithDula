import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

// Exercise the real route handlers and SQL against disposable PostgreSQL, without live accounts.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const database = new PGlite();
let identity = null;
const modules = new Map();

function sql(strings, ...values) {
  const query = typeof strings === 'string' ? strings : strings.reduce((text, part, index) => text + (index ? `$${index}` : '') + part, '');
  const params = typeof strings === 'string' ? values[0] || [] : values;
  const execute = async client => (await client.query(query, params)).rows;
  return { execute, then: (resolve, reject) => execute(database).then(resolve, reject) };
}
sql.transaction = queries => database.transaction(async client => {
  const results = [];
  for (const query of queries) results.push(await query.execute(client));
  return results;
});

function load(relative) {
  const filename = path.join(root, relative);
  if (modules.has(filename)) return modules.get(filename).exports;
  const module = { exports: {} };
  modules.set(filename, module);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const localRequire = name => {
    if (name === '@/lib/db') return { sql };
    if (name === '@/lib/auth-server') return {
      getAuthUser: async () => identity,
      signToken: async () => 'test-session', AUTH_COOKIE_NAME: 'cwd_session',
      hashPassword: async () => 'test-password-hash',
    };
    if (name === '@/lib/exam-grading') return { recalculateExamAttempts: async () => {} };
    if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
    return require(name);
  };
  new Function('require', 'module', 'exports', source)(localRequire, module, module.exports);
  return module.exports;
}

async function call(route, method = 'GET', body, query = '', id) {
  const handler = load(`app/api/${route}/route.ts`)[method];
  const response = await handler(new Request(`http://localhost/api/${route}${query}`, {
    method, ...(body === undefined ? {} : body instanceof FormData ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }), { params: { id } });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
}

async function createAccount(name, role, isStudent = role === 'student') {
  const [user] = await sql`INSERT INTO users (email, password_hash, full_name, role) VALUES (${`${name}@example.test`}, 'test', ${name}, ${role}) RETURNING *`;
  await sql`INSERT INTO profiles (id, full_name, role, school, is_student) VALUES (${user.id}, ${name}, ${role}, 'Test school', ${isStudent})`;
  return user;
}

test('student profiles and two-part progress', async t => {
  try {
    for (const file of fs.readdirSync(path.join(root, 'migrations')).filter(name => name.endsWith('.sql')).sort()) {
      let legacy;
      if (file.startsWith('009_')) {
        [legacy] = await sql`INSERT INTO users (email, password_hash, full_name, role) VALUES ('legacy@example.test', 'test', 'Legacy student', 'student') RETURNING id`;
        await sql`INSERT INTO profiles (id, full_name, role) VALUES (${legacy.id}, 'Legacy student', 'student')`;
      }
      await database.exec(fs.readFileSync(path.join(root, 'migrations', file), 'utf8'));
      if (legacy) {
        await t.test('fresh migration adds school and labels existing student accounts', async () => {
          const [profile] = await sql`SELECT school, is_student FROM profiles WHERE id = ${legacy.id}`;
          assert.deepEqual(profile, { school: '', is_student: true });
        });
        await sql`DELETE FROM users WHERE id = ${legacy.id}`;
      }
    }
    const teacher = await createAccount('teacher', 'teacher');
    const otherTeacher = await createAccount('other-teacher', 'teacher');
    const alice = await createAccount('alice', 'student');
    const bob = await createAccount('bob', 'student');
    const pending = await createAccount('pending', 'student');
    const inactive = await createAccount('inactive', 'student', false);
    let paperId;
    const paperBody = { title: 'Paper 01', paper_date: '2026-12-01', part1_max: 50, part2_max: 100 };
    const saveMark = (student, part1_score, part2_score) => call('papers/[id]/marks', 'PUT', { student_id: student.id, part1_score, part2_score }, '', paperId);

    await t.test('unauthenticated and student users cannot administer students, papers, or marks', async () => {
      for (const user of [null, alice]) {
        identity = user;
        const expected = user ? 403 : 401;
        assert.equal((await call('students')).status, expected);
        assert.equal((await call('papers', 'POST', paperBody)).status, expected);
        assert.equal((await call('students/[id]', 'PATCH', { is_student: true }, '', bob.id)).status, expected);
        assert.equal((await saveMark(alice, 10, 20)).status, expected);
      }
    });
    await t.test('teacher creates papers with valid numeric maximums and dates', async () => {
      identity = teacher;
      for (const invalid of [{ part1_max: 0 }, { part2_max: '100' }, { paper_date: '2026-02-30' }, { title: ' ' }]) {
        assert.equal((await call('papers', 'POST', { ...paperBody, ...invalid })).status, 400);
      }
      const result = await call('papers', 'POST', paperBody);
      assert.equal(result.status, 201);
      assert.equal(result.body.paper.part1_max, 50);
      paperId = result.body.paper.id;
    });
    await t.test('teacher searches by school and marks only flagged student accounts', async () => {
      identity = teacher;
      assert.equal((await call('students', 'GET', undefined, '?q=Test%20school')).body.students.length, 4);
      assert.equal((await call('students', 'GET', undefined, '?q=bob%40example.test')).body.students[0].id, bob.id);
      const rows = await call('papers/[id]/marks', 'GET', undefined, `?student_id=${alice.id}`, paperId);
      assert.equal(rows.body.marks.length, 1);
      assert.equal(rows.body.marks[0].student_id, alice.id);
      assert.equal((await saveMark(inactive, 10, 20)).status, 400);
      assert.equal((await saveMark(alice, 51, 20)).status, 400);
      assert.equal((await saveMark(alice, 10, -1)).status, 400);
      assert.equal((await saveMark(alice, '10', 20)).status, 400);
      assert.equal((await saveMark(alice, 40, 80)).status, 200);
      assert.equal((await saveMark(bob, 20, 60)).status, 200);
      assert.equal((await saveMark(pending, 50, null)).status, 200);
      await sql`INSERT INTO paper_marks VALUES (${paperId}, ${inactive.id}, 50, 100, now())`;
    });
    await t.test('averages exclude pending parts and inactive students, and combine complete pairs only', async () => {
      identity = alice;
      const result = await call('progress');
      assert.equal(result.status, 200);
      const [point] = result.body.points;
      assert.equal(typeof point.part1_score, 'number');
      assert.equal(point.part1_average, 110 / 3);
      assert.equal(point.part1_highest, 50);
      assert.equal(point.part2_average, 70);
      assert.equal(point.part2_highest, 80);
      assert.equal(point.combined_average, 100);
      assert.equal(point.combined_highest, 120);
      assert.equal(point.combined_count, 2);
      const { getProgressValues, percentage } = load('lib/progress.ts');
      assert.equal(getProgressValues(point, 'combined').score, 120);
      assert.equal(percentage(120, 150), 80);
      identity = pending;
      const incomplete = (await call('progress')).body.points[0];
      assert.equal(getProgressValues(incomplete, 'combined').score, null);
      assert.equal(getProgressValues(incomplete, 'part1').score, 50);
    });
    await t.test('zero and decimal marks are retained; resaving updates one record', async () => {
      identity = teacher;
      assert.equal((await saveMark(alice, 0, 75.5)).status, 200);
      assert.equal((await saveMark(alice, 0, 76.5)).status, 200);
      identity = alice;
      const point = (await call('progress')).body.points[0];
      assert.equal(point.part1_score, 0);
      assert.equal(point.part2_score, 76.5);
      assert.equal((await sql`SELECT * FROM paper_marks WHERE paper_id = ${paperId} AND student_id = ${alice.id}`).length, 1);
    });
    await t.test('parts release independently and the newest created marked paper wins over dates and empty papers', async () => {
      const { getReleasedResults, percentage } = load('lib/progress.ts');
      await sql`UPDATE progress_papers SET created_at = '2026-01-01' WHERE id = ${paperId}`;
      const [newer] = await sql`INSERT INTO progress_papers (teacher_id, title, paper_date, part1_max, part2_max, created_at)
        VALUES (${teacher.id}, 'Newer backdated paper', '2025-01-01', 50, 100, '2026-02-01') RETURNING id`;
      const [empty] = await sql`INSERT INTO progress_papers (teacher_id, title, paper_date, part1_max, part2_max, created_at)
        VALUES (${teacher.id}, 'Newest unmarked paper', '2027-01-01', 50, 100, '2026-03-01') RETURNING id`;
      const [inactiveOnly] = await sql`INSERT INTO progress_papers (teacher_id, title, paper_date, part1_max, part2_max, created_at)
        VALUES (${teacher.id}, 'Inactive marks only', '2027-02-01', 50, 100, '2026-04-01') RETURNING id`;
      try {
        identity = teacher;
        assert.equal((await call('papers/[id]/marks', 'PUT', { student_id: alice.id, part1_score: 0, part2_score: null }, '', newer.id)).status, 200);
        await sql`INSERT INTO paper_marks (paper_id, student_id, part1_score) VALUES (${inactiveOnly.id}, ${inactive.id}, 50)`;
        identity = alice;
        let points = (await call('progress')).body.points;
        assert.deepEqual(points.map(point => point.id), [paperId, newer.id]);
        let results = getReleasedResults(points);
        assert.deepEqual(results.map(result => [result.paper_id, result.part]), [[paperId, 'part1'], [paperId, 'part2'], [newer.id, 'part1']]);
        assert.equal(results.at(-1).score, 0);
        assert.equal(percentage(results.at(-1).score, results.at(-1).maximum), 0);
        identity = bob;
        results = getReleasedResults((await call('progress')).body.points);
        assert.equal(results.at(-1).paper_id, newer.id);
        assert.equal(results.at(-1).score, null);
        identity = teacher;
        await call('papers/[id]/marks', 'PUT', { student_id: alice.id, part1_score: 0, part2_score: 90 }, '', newer.id);
        identity = alice;
        results = getReleasedResults((await call('progress')).body.points);
        assert.equal(results.at(-1).part, 'part2');
        assert.equal(results.at(-1).score, 90);
        identity = teacher;
        await call('papers/[id]/marks', 'PUT', { student_id: alice.id, part1_score: 0, part2_score: null }, '', newer.id);
        identity = alice;
        assert.equal(getReleasedResults((await call('progress')).body.points).at(-1).part, 'part1');
        identity = teacher;
        await call('papers/[id]/marks', 'PUT', { student_id: alice.id, part1_score: null, part2_score: null }, '', newer.id);
        identity = alice;
        assert.equal(getReleasedResults((await call('progress')).body.points).at(-1).paper_id, paperId);
      } finally {
        for (const id of [newer.id, empty.id, inactiveOnly.id]) await sql`DELETE FROM progress_papers WHERE id = ${id}`;
      }
    });
    await t.test('a student without any personal marks can see released class results and rankings', async () => {
      const newcomer = await createAccount('unmarked-newcomer', 'student');
      try {
        identity = newcomer;
        const progress = await call('progress');
        assert.equal(progress.status, 200);
        assert.equal(progress.body.points.length, 1);
        assert.equal(progress.body.points[0].part1_score, null);
        assert.equal(progress.body.points[0].part2_score, null);
        const top = await call('progress/top-performers', 'GET', undefined, `?paper_id=${paperId}&part=part1`);
        assert.equal(top.status, 200);
        assert.equal(top.body.performers[0].student_id, pending.id);
      } finally { await sql`DELETE FROM users WHERE id = ${newcomer.id}`; }
    });
    await t.test('top performers rank each part separately, preserve zero, and omit pending and inactive students', async () => {
      identity = alice;
      const getTop = part => call('progress/top-performers', 'GET', undefined, `?paper_id=${paperId}&part=${part}`);
      const part1 = await getTop('part1');
      assert.equal(part1.status, 200);
      assert.deepEqual(part1.body.performers.map(row => [row.student_id, row.rank, row.score]), [[pending.id, 1, 50], [bob.id, 2, 20], [alice.id, 3, 0]]);
      const part2 = await getTop('part2');
      assert.deepEqual(part2.body.performers.map(row => [row.student_id, row.rank, row.score]), [[alice.id, 1, 76.5], [bob.id, 2, 60]]);
      assert.deepEqual(Object.keys(part2.body.performers[0]).sort(), ['avatar_url', 'full_name', 'rank', 'school', 'score', 'student_id']);
      assert.equal((await getTop('combined')).status, 400);
      assert.equal((await call('progress/top-performers', 'GET', undefined, '?paper_id=invalid&part=part1')).status, 400);
      identity = teacher;
      await saveMark(bob, 50, 60);
      identity = alice;
      const tied = await getTop('part1');
      assert.deepEqual(tied.body.performers.map(row => row.rank), [1, 1, 3]);
      identity = teacher;
      await saveMark(bob, 20, 60);
      identity = otherTeacher;
      assert.equal((await getTop('part1')).status, 404);
      identity = inactive;
      assert.equal((await getTop('part1')).status, 403);
      identity = null;
      assert.equal((await getTop('part1')).status, 401);
    });
    await t.test('top ten rankings include ties at the boundary', async () => {
      const accounts = [];
      const [rankingPaper] = await sql`INSERT INTO progress_papers (teacher_id, title, paper_date, part1_max, part2_max)
        VALUES (${teacher.id}, 'Ranking boundary', '2026-01-01', 50, 100) RETURNING id`;
      try {
        for (let index = 0; index < 12; index++) {
          const account = await createAccount(`ranking-${index}`, 'student');
          accounts.push(account);
          const score = index === 10 ? 41 : 50 - index;
          await sql`INSERT INTO paper_marks (paper_id, student_id, part1_score) VALUES (${rankingPaper.id}, ${account.id}, ${score})`;
        }
        identity = alice;
        const top = await call('progress/top-performers', 'GET', undefined, `?paper_id=${rankingPaper.id}&part=part1`);
        assert.equal(top.body.performers.length, 11);
        assert.deepEqual(top.body.performers.slice(-2).map(row => row.rank), [10, 10]);
        assert.equal(top.body.performers.some(row => row.student_id === accounts[11].id), false);
        const unmarked = await call('progress/top-performers', 'GET', undefined, `?paper_id=${rankingPaper.id}&part=part2`);
        assert.deepEqual(unmarked.body.performers, []);
      } finally {
        await sql`DELETE FROM progress_papers WHERE id = ${rankingPaper.id}`;
        for (const account of accounts) await sql`DELETE FROM users WHERE id = ${account.id}`;
      }
    });
    await t.test('student progress is private and teacher papers are isolated', async () => {
      identity = alice;
      assert.equal((await call('progress', 'GET', undefined, `?student_id=${bob.id}`)).status, 403);
      identity = inactive;
      assert.equal((await call('progress')).status, 403);
      identity = otherTeacher;
      assert.deepEqual((await call('papers')).body.papers, []);
      assert.equal((await saveMark(alice, 10, 10)).status, 404);
      assert.equal((await call('papers/[id]/marks', 'GET', undefined, '', paperId)).status, 404);
      assert.equal((await call('papers/[id]', 'PATCH', paperBody, '', paperId)).status, 404);
      assert.deepEqual((await call('progress', 'GET', undefined, `?student_id=${alice.id}`)).body.points, []);
    });
    await t.test('maximums cannot be lowered below existing scores; direct SQL also enforces ranges', async () => {
      identity = teacher;
      assert.equal((await call('papers/[id]', 'PATCH', { ...paperBody, part1_max: 10 }, '', paperId)).status, 400);
      await assert.rejects(Promise.resolve(sql`UPDATE paper_marks SET part2_score = 101 WHERE paper_id = ${paperId} AND student_id = ${alice.id}`), /cannot exceed/);
      assert.equal((await call('papers/[id]', 'PATCH', { ...paperBody, title: 'Updated paper' }, '', paperId)).status, 200);
    });
    await t.test('profile edits sync account details and cannot change roles, labels, or another account', async () => {
      identity = alice;
      const details = { full_name: 'Alice Updated', email: 'alice.updated@example.test', phone: '0771234567', school: 'New school' };
      const result = await call('profile', 'PATCH', details);
      assert.equal(result.status, 200);
      assert.match(result.cookie, /cwd_session=/);
      assert.equal(result.body.profile.school, 'New school');
      const [account] = await sql`SELECT * FROM users WHERE id = ${alice.id}`;
      assert.equal(account.full_name, details.full_name);
      assert.equal(account.email, details.email);
      assert.equal(account.phone, details.phone);
      const session = await call('auth/session');
      assert.equal(session.body.user.email, details.email);
      assert.equal(session.body.profile.school, details.school);
      assert.equal((await call('profile', 'PATCH', { ...details, is_student: true })).status, 400);
      assert.equal((await call('profile', 'PATCH', { ...details, role: 'teacher' })).status, 400);
      assert.equal((await call('data', 'POST', { table: 'profiles', action: 'update', filters: [{ column: 'id', operator: 'eq', value: bob.id }], data: { is_student: true } })).status, 403);
      assert.equal((await call('data', 'POST', { table: 'users', action: 'select' })).status, 400);
      const profiles = await call('data', 'POST', { table: 'profiles', action: 'select' });
      assert.equal(profiles.body.data.length, 1);
      assert.equal(profiles.body.data[0].id, alice.id);
      const duplicate = await call('profile', 'PATCH', { ...details, email: bob.email, school: 'Should roll back' });
      assert.equal(duplicate.status, 409);
      assert.equal((await sql`SELECT school FROM profiles WHERE id = ${alice.id}`)[0].school, 'New school');
    });
    await t.test('profile photos validate files, persist bytes, and update only the signed-in student', async () => {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
      const upload = (bytes = png, type = 'image/png') => {
        const body = new FormData();
        body.append('file', new Blob([bytes], { type }), 'photo.png');
        body.append('student_id', bob.id);
        return call('profile/photo', 'POST', body);
      };
      identity = null;
      assert.equal((await upload()).status, 401);
      assert.equal((await call('profile/photo', 'DELETE')).status, 401);
      identity = alice;
      const [{ count: initialCount }] = await sql`SELECT COUNT(*)::int AS count FROM stored_files`;
      assert.equal((await call('profile/photo', 'POST', new FormData())).status, 400);
      assert.equal((await upload(Buffer.from('<svg></svg>'), 'image/svg+xml')).status, 400);
      assert.equal((await upload(Buffer.from('not an image'))).status, 400);
      assert.equal((await upload(Buffer.alloc(0))).status, 400);
      assert.equal((await upload(Buffer.alloc(2 * 1024 * 1024 + 1))).status, 400);
      assert.equal((await sql`SELECT COUNT(*)::int AS count FROM stored_files`)[0].count, initialCount);
      const uploaded = await upload();
      assert.equal(uploaded.status, 200);
      assert.match(uploaded.body.avatar_url, /^\/api\/files\/[a-f0-9-]+\/profile\.png$/);
      const own = (await call('auth/session')).body.profile;
      assert.equal(own.avatar_url, uploaded.body.avatar_url);
      assert.equal((await sql`SELECT avatar_url FROM profiles WHERE id = ${bob.id}`)[0].avatar_url, null);
      const stored = await load('lib/file-storage.ts').getFileFromNeon(uploaded.body.avatar_url.split('/')[3]);
      assert.deepEqual(stored.buffer, png);
      assert.equal(stored.mimeType, 'image/png');
      const ranking = await call('progress/top-performers', 'GET', undefined, `?paper_id=${paperId}&part=part2`);
      assert.equal(ranking.body.performers.find(row => row.student_id === alice.id).avatar_url, uploaded.body.avatar_url);
      const replacement = await upload();
      assert.notEqual(replacement.body.avatar_url, uploaded.body.avatar_url);
      assert.equal((await call('profile/photo', 'DELETE')).status, 200);
      assert.equal((await call('auth/session')).body.profile.avatar_url, null);
      assert.equal((await call('profile/photo', 'DELETE')).status, 200);
      // Leave a photo in place to verify the new migration preserves it on repeated runs.
      await upload();
      await database.exec(fs.readFileSync(path.join(root, 'migrations/010_student_profile_photos.sql'), 'utf8'));
      assert.match((await call('auth/session')).body.profile.avatar_url, /^\/api\/files\//);
    });
    await t.test('turning off a student label revokes progress and retains their marks', async () => {
      identity = teacher;
      assert.equal((await call('students/[id]', 'PATCH', { is_student: false }, '', alice.id)).status, 200);
      identity = alice;
      assert.equal((await call('progress')).status, 403);
      assert.equal((await sql`SELECT * FROM paper_marks WHERE student_id = ${alice.id}`).length, 1);
    });
    await t.test('migration preserves existing labels and marks when tables already exist', async () => {
      await database.exec(fs.readFileSync(path.join(root, 'migrations/009_student_profiles_and_progress.sql'), 'utf8'));
      assert.equal((await sql`SELECT is_student FROM profiles WHERE id = ${alice.id}`)[0].is_student, false);
      assert.equal((await sql`SELECT * FROM paper_marks WHERE student_id = ${alice.id}`).length, 1);
    });
    await t.test('clearing both parts removes only that student’s mark for that paper', async () => {
      identity = teacher;
      assert.equal((await saveMark(bob, null, null)).status, 200);
      assert.equal((await sql`SELECT * FROM paper_marks WHERE student_id = ${bob.id}`).length, 0);
      assert.equal((await sql`SELECT * FROM paper_marks WHERE student_id = ${pending.id}`).length, 1);
    });
    await t.test('new student registration includes school and a server-assigned student label', async () => {
      identity = null;
      const result = await call('auth/signup', 'POST', {
        email: 'new-student@example.test', password: 'test-password', full_name: 'New student',
        role: 'student', phone: '0771111111', school: 'New school', is_student: false,
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.profile.school, 'New school');
      assert.equal(result.body.profile.is_student, true);
    });
  } finally { await database.close(); }
});
