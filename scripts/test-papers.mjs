import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';
import JSZip from 'jszip';

const pixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=',
  'base64'
);
async function mcqZip(
  entries = [
    ['1-3.png', pixelPng],
    ['Q2_b.png', pixelPng],
  ],
  fields = {}
) {
  const zip = new JSZip();
  for (const [name, data] of entries) zip.file(name, data);
  const form = new FormData();
  form.append(
    'file',
    new Blob([await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })], {
      type: 'application/zip',
    }),
    'questions.zip'
  );
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return form;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const database = new PGlite();
const modules = new Map();
let identity = null;
function sql(strings, ...values) {
  const query =
    typeof strings === 'string'
      ? strings
      : strings.reduce((text, part, index) => text + (index ? `$${index}` : '') + part, '');
  const params = typeof strings === 'string' ? values[0] || [] : values;
  const execute = async (client) => (await client.query(query, params)).rows;
  return { execute, then: (resolve, reject) => execute(database).then(resolve, reject) };
}
sql.transaction = (queries) =>
  database.transaction(async (client) => {
    const result = [];
    for (const query of queries) result.push(await query.execute(client));
    return result;
  });
function load(relative) {
  const filename = path.join(root, relative);
  if (modules.has(filename)) return modules.get(filename).exports;
  const module = { exports: {} };
  modules.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (name) => {
    if (name === '@/lib/db') return { sql };
    if (name === '@/lib/auth-server') return { getAuthUser: async () => identity };
    if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}
async function call(route, method = 'GET', body, params = {}, search = '') {
  const response = await load(`app/api/${route}/route.ts`)[method](
    new Request(`http://localhost/api/${route}${search}`, {
      method,
      ...(body === undefined
        ? {}
        : body instanceof FormData
          ? { body }
          : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    }),
    { params }
  );
  return { status: response.status, body: await response.json() };
}
async function account(name, role = 'student', label = false) {
  return (
    await sql`INSERT INTO users (email,password_hash,full_name,role,is_student) VALUES (${`${name}@test.local`},'test-hash',${name},${role},${label}) RETURNING *`
  )[0];
}
const groupChange = (student, ids) =>
  call('students/[id]', 'PATCH', { group_ids: ids }, { id: student.id });
const read = (table, filters = [], select = '*') =>
  call('data', 'POST', { table, action: 'select', select, filters });
const eq = (column, value) => ({ column, operator: 'eq', value });

test('rebuilt group paper workspaces preserve and isolate online and physical results', async (t) => {
  try {
    for (const file of fs
      .readdirSync(path.join(root, 'migrations'))
      .filter((name) => name.endsWith('.sql') && name < '013_')
      .sort())
      await database.exec(fs.readFileSync(path.join(root, 'migrations', file), 'utf8'));
    const teacher = await account('teacher', 'teacher'),
      otherTeacher = await account('other', 'teacher');
    const alice = await account('alice'),
      bob = await account('bob'),
      outsider = await account('outsider');
    const groupNames = [
      '2027 Theory Clz papers',
      '2027 Paper Clz Papers',
      '2027 Term Papers',
      '2027 Special Papers',
    ];
    const groups = {};
    for (const name of groupNames) {
      const [group] =
        await sql`INSERT INTO student_groups (teacher_id,name) VALUES (${teacher.id},${name}) RETURNING *`;
      groups[name] = group;
    }
    const theory = groups[groupNames[0]],
      paperClass = groups[groupNames[1]],
      term = groups[groupNames[2]],
      special = groups[groupNames[3]];
    await sql`INSERT INTO student_group_members (group_id,student_id) VALUES (${theory.id},${alice.id}),(${theory.id},${bob.id})`;
    const legacy = [];
    for (const title of [
      'Chemistry Paper 01',
      'Chemistry Paper 03',
      'Paper Class Day 02',
      'Christmas Special Paper',
    ]) {
      const [exam] =
        await sql`INSERT INTO exams (teacher_id,title,is_published) VALUES (${teacher.id},${title},true) RETURNING *`;
      await sql`INSERT INTO exam_groups VALUES (${exam.id},${theory.id},${teacher.id})`;
      await sql`INSERT INTO questions (exam_id,question_text,option_a,option_b,option_c,option_d,option_e,correct_option,order_index) VALUES
    (${exam.id},'First question','1','2','3','4','5','a',0),(${exam.id},'Second question','1','2','3','4','5','b',1)`;
      const [attempt] =
        await sql`INSERT INTO exam_attempts (exam_id,student_id,score,total_points,is_graded,submitted_at) VALUES (${exam.id},${alice.id},1,2,true,now()) RETURNING *`;
      const [q] =
        await sql`SELECT id FROM questions WHERE exam_id=${exam.id} ORDER BY order_index LIMIT 1`;
      await sql`INSERT INTO student_answers (attempt_id,question_id,selected_option,is_correct) VALUES (${attempt.id},${q.id},'a',true)`;
      legacy.push(exam);
    }
    const [physical] =
      await sql`INSERT INTO progress_papers (teacher_id,title,paper_date,part1_max,part2_max) VALUES (${teacher.id},'Season 1 Paper 1','2026-12-18',50,50) RETURNING *`;
    await sql`INSERT INTO paper_marks (paper_id,student_id,part1_score) VALUES (${physical.id},${alice.id},20),(${physical.id},${bob.id},0)`;
    const counts = {};
    for (const table of ['users', 'questions', 'exam_attempts', 'student_answers', 'paper_marks'])
      counts[table] = (await sql(`SELECT count(*)::int AS count FROM ${table}`))[0].count;
    for (const name of [
      '013_unified_group_papers.sql',
      '014_restore_paper_group_catalogue.sql',
      '015_independent_paper_parts.sql',
      '016_preserve_part1_delivery_history.sql',
      '017_optional_paper_parts.sql',
      '018_editable_paper_questions.sql',
    ])
      await database.transaction((tx) =>
        tx.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'))
      );
    const context = (group, paper) => ({ id: group.id, paperId: paper.id });
    const session = (group, paper, method = 'GET', body) =>
      call('workspaces/[id]/papers/[paperId]/attempt', method, body, context(group, paper));
    const submit = (group, paper, body) =>
      call('workspaces/[id]/papers/[paperId]/submit', 'POST', body, context(group, paper));
    const progress = (group, student) =>
      call(
        'workspaces/[id]/progress',
        'GET',
        undefined,
        { id: group.id },
        student ? `?student_id=${student.id}` : ''
      );
    const payload = (mode, ids, extra = {}) => ({
      title: 'New ' + mode,
      delivery_mode: mode,
      paper_date: '2026-12-29',
      part1_max: 50,
      part2_max: mode === 'online' ? 0 : 100,
      group_ids: ids,
      duration_minutes: 120,
      question_count: 2,
      is_published: true,
      ...extra,
    });
    await t.test(
      'migration keeps original primary keys and restores named papers into the intended groups',
      async () => {
        for (const [table, count] of Object.entries(counts))
          assert.equal((await sql(`SELECT count(*)::int AS count FROM ${table}`))[0].count, count);
        identity = teacher;
        assert.equal((await call('papers')).body.papers.length, 5);
        const mapping =
          await sql`SELECT p.id,p.delivery_mode,g.name FROM papers p JOIN paper_groups pg ON pg.paper_id=p.id JOIN student_groups g ON g.id=pg.group_id`;
        assert.equal(mapping.find((row) => row.id === physical.id).delivery_mode, 'physical');
        assert.equal(mapping.find((row) => row.id === physical.id).name, paperClass.name);
        assert.equal(mapping.find((row) => row.id === legacy[0].id).name, term.name);
        assert.equal(mapping.find((row) => row.id === legacy[1].id).name, term.name);
        assert.equal(mapping.find((row) => row.id === legacy[2].id).name, paperClass.name);
        assert.equal(mapping.find((row) => row.id === legacy[3].id).name, special.name);
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM student_group_members WHERE group_id=${term.id}`
          )[0].count,
          2
        );
      }
    );
    await t.test('each student workspace contains only papers assigned to that group', async () => {
      identity = alice;
      assert.equal(
        (await call('workspaces/[id]', 'GET', undefined, { id: term.id })).body.papers.length,
        2
      );
      assert.equal(
        (await call('workspaces/[id]', 'GET', undefined, { id: paperClass.id })).body.papers.length,
        2
      );
      assert.equal(
        (await call('workspaces/[id]', 'GET', undefined, { id: special.id })).body.papers.length,
        1
      );
      assert.equal(
        (await call('workspaces/[id]', 'GET', undefined, { id: theory.id })).body.papers.length,
        0
      );
      assert.equal((await call('groups')).body.groups.length, 4);
      identity = outsider;
      assert.equal((await call('workspaces/[id]', 'GET', undefined, { id: term.id })).status, 404);
    });
    await t.test(
      'physical Part I marks and zero values populate Overall without inventing Part II',
      async () => {
        identity = alice;
        const result = await progress(paperClass);
        assert.equal(result.status, 200);
        const point = result.body.points.find((point) => point.id === physical.id);
        assert.equal(point.part1_score, 20);
        assert.equal(point.part2_score, null);
        assert.equal(point.part1_average, 10);
        assert.equal(point.part1_count, 2);
        assert.equal(point.part2_count, 0);
        assert.equal(point.combined_score, 20);
        assert.equal(point.combined_maximum, 50);
        assert.equal(point.combined_average, 10);
        const { getProgressValues } = load('lib/progress.ts');
        assert.equal(getProgressValues(point, 'combined').score, 20);
        const top = await call(
          'workspaces/[id]/top-performers',
          'GET',
          undefined,
          { id: paperClass.id },
          `?paper_id=${physical.id}&part=overall`
        );
        assert.equal(top.body.performers.length, 2);
        assert.equal(top.body.performers[1].score, 0);
        identity = bob;
        assert.equal(
          (await progress(paperClass)).body.points.find((point) => point.id === physical.id)
            .combined_score,
          0
        );
      }
    );
    await t.test(
      'student dashboard isolates memberships and own scores, and counts a shared paper once',
      async () => {
        await sql`INSERT INTO paper_groups (paper_id,group_id,teacher_id) VALUES (${legacy[0].id},${special.id},${teacher.id})`;
        const [hidden] =
          await sql`INSERT INTO papers (teacher_id,title,is_published) VALUES (${teacher.id},'Hidden dashboard paper',false) RETURNING *`;
        await sql`INSERT INTO paper_groups (paper_id,group_id,teacher_id) VALUES (${hidden.id},${term.id},${teacher.id})`;
        try {
          identity = alice;
          const response = await call(
            'student/dashboard',
            'GET',
            undefined,
            {},
            `?student_id=${bob.id}`
          );
          assert.equal(response.status, 200);
          const dashboard = response.body;
          assert.equal(dashboard.stats.class_count, 4);
          assert.equal(dashboard.stats.result_count, 5);
          assert.equal(dashboard.stats.completed_count, 4);
          assert.equal(dashboard.stats.average_percentage, 48);
          assert.equal(dashboard.stats.best_percentage, 50);
          const shared = dashboard.progress.filter((result) => result.id === legacy[0].id);
          assert.equal(shared.length, 1);
          assert.equal(shared[0].classes.length, 2);
          const partial = dashboard.progress.find((result) => result.id === physical.id);
          assert.equal(partial.score, 20);
          assert.equal(partial.maximum, 50);
          assert.equal(partial.complete, false);
          assert.equal(JSON.stringify(dashboard).includes(hidden.title), false);
          assert.equal(JSON.stringify(dashboard).includes('correct_option'), false);
          assert.equal(JSON.stringify(dashboard).includes('password_hash'), false);
          identity = bob;
          const own = await call('student/dashboard');
          assert.equal(own.body.stats.result_count, 1);
          assert.equal(own.body.stats.average_percentage, 0);
          identity = outsider;
          const empty = await call('student/dashboard');
          assert.equal(empty.status, 200);
          assert.equal(empty.body.stats.class_count, 0);
          assert.equal(empty.body.stats.average_percentage, null);
          assert.deepEqual(empty.body.exams, []);
          assert.deepEqual(empty.body.progress, []);
          identity = teacher;
          assert.equal((await call('student/dashboard')).status, 403);
          identity = null;
          assert.equal((await call('student/dashboard')).status, 401);
        } finally {
          await sql`DELETE FROM paper_groups WHERE paper_id=${legacy[0].id} AND group_id=${special.id}`;
          await sql`DELETE FROM papers WHERE id=${hidden.id}`;
        }
      }
    );
    await t.test(
      'all existing online results appear in the same progress and rankings as physical marks',
      async () => {
        identity = alice;
        const result = await progress(term);
        assert.equal(result.body.points.length, 2);
        assert.equal(result.body.points[0].part1_score, 1);
        assert.equal(result.body.points[0].combined_maximum, 2);
        const point = (await progress(paperClass)).body.points.find(
          (point) => point.id === legacy[2].id
        );
        assert.equal(point.combined_score, 1);
        assert.equal(point.part2_count, 0);
        assert.equal((await session(term, legacy[0])).body.questions[0].correct_option, 'a');
      }
    );
    await t.test(
      'physical exams cannot be started online and generic exam APIs cannot expose keys',
      async () => {
        identity = alice;
        assert.equal((await session(paperClass, physical, 'POST')).status, 400);
        assert.equal((await read('questions', [eq('exam_id', legacy[0].id)])).status, 410);
        assert.equal((await call('progress')).status, 410);
        const own = await read('users');
        assert.equal(own.body.data.length, 1);
        assert.equal('password_hash' in own.body.data[0], false);
      }
    );
    let groupA, groupB, sharedPhysical, newOnline;
    await t.test(
      'teachers create physical and online papers with several group assignments',
      async () => {
        identity = teacher;
        groupA = (await call('groups', 'POST', { name: 'Small class A' })).body.group;
        groupB = (await call('groups', 'POST', { name: 'Small class B' })).body.group;
        await groupChange(alice, [
          term.id,
          paperClass.id,
          special.id,
          theory.id,
          groupA.id,
          groupB.id,
        ]);
        await groupChange(bob, [term.id, paperClass.id, special.id, theory.id, groupA.id]);
        await groupChange(outsider, [groupB.id]);
        sharedPhysical = (
          await call(
            'papers',
            'POST',
            payload('physical', [groupA.id, groupB.id], { title: 'Shared physical', part2_max: 0 })
          )
        ).body.paper;
        const created = await call(
          'papers',
          'POST',
          payload('online', [groupA.id, groupB.id], { title: 'Shared online' })
        );
        assert.equal(created.status, 200);
        newOnline = created.body.paper;
        assert.equal(newOnline.is_published, false);
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM paper_groups WHERE paper_id=${newOnline.id}`
          )[0].count,
          2
        );
        identity = alice;
        assert.equal((await session(groupA, newOnline)).status, 404);
      }
    );
    await t.test('each paper part has independent delivery and time windows', async () => {
      identity = teacher;
      for (const first of ['online', 'physical'])
        for (const second of ['online', 'physical']) {
          const body = payload(first, [groupA.id], {
            title: `Independent ${first}/${second}`,
            is_published: false,
            part2_max: 50,
            part2_delivery_mode: second,
            start_time: '2027-02-01T03:00:00Z',
            end_time: '2027-02-01T04:00:00Z',
            part2_start_time: '2027-02-01T05:00:00Z',
            part2_end_time: '2027-02-01T07:00:00Z',
          });
          const result = await call('papers', 'POST', body);
          assert.equal(result.status, 200);
          const configured = result.body.paper;
          assert.equal(configured.delivery_mode, first);
          assert.equal(configured.part2_delivery_mode, second);
          assert.equal(Date.parse(configured.start_time), Date.parse(body.start_time));
          assert.equal(Date.parse(configured.part2_start_time), Date.parse(body.part2_start_time));
          const invalid = await call(
            'papers/[id]',
            'PATCH',
            { ...body, part2_end_time: body.part2_start_time },
            { id: configured.id }
          );
          assert.equal(invalid.status, 400);
          assert.match(invalid.body.error, /Part II/);
          await sql`DELETE FROM papers WHERE id=${configured.id}`;
        }
      const { partAvailability } = load('lib/paper-parts.ts');
      const settings = {
        delivery_mode: 'physical',
        part2_delivery_mode: 'online',
        part1_max: 50,
        part2_max: 50,
        start_time: '2027-02-01T03:00:00Z',
        end_time: '2027-02-01T04:00:00Z',
        part2_start_time: '2027-02-01T05:00:00Z',
        part2_end_time: '2027-02-01T07:00:00Z',
      };
      const at = Date.parse('2027-02-01T06:00:00Z');
      assert.equal(partAvailability(settings, 1, at), 'closed');
      assert.equal(partAvailability(settings, 2, at), 'open');
    });
    await t.test(
      'group comparisons and rankings are isolated, even for the same shared paper',
      async () => {
        identity = teacher;
        for (const [student, score] of [
          [alice, 10],
          [bob, 20],
          [outsider, 40],
        ])
          assert.equal(
            (
              await call(
                'papers/[id]/marks',
                'PUT',
                { student_id: student.id, part1_score: score, part2_score: null },
                { id: sharedPhysical.id }
              )
            ).status,
            200
          );
        identity = alice;
        const a = (await progress(groupA)).body.points.find(
            (point) => point.id === sharedPhysical.id
          ),
          b = (await progress(groupB)).body.points.find((point) => point.id === sharedPhysical.id);
        assert.equal(a.part1_average, 15);
        assert.equal(a.part1_highest, 20);
        assert.equal(a.part1_count, 2);
        assert.equal(b.part1_average, 25);
        assert.equal(b.part1_highest, 40);
        assert.equal(b.part1_count, 2);
        identity = bob;
        assert.equal((await progress(groupB)).status, 404);
        assert.equal(
          (
            await call(
              'workspaces/[id]/top-performers',
              'GET',
              undefined,
              { id: groupA.id },
              `?paper_id=${legacy[0].id}&part=part1`
            )
          ).status,
          404
        );
      }
    );
    let onlineQuestions;
    await t.test(
      'online drafts require a complete key before publishing, with teacher ownership enforced',
      async () => {
        identity = teacher;
        const detail = await call('papers/[id]', 'GET', undefined, { id: newOnline.id });
        onlineQuestions = detail.body.questions;
        const config = { ...newOnline, group_ids: [groupA.id, groupB.id], is_published: true };
        assert.equal(
          (await call('papers/[id]', 'PATCH', config, { id: newOnline.id })).status,
          400
        );
        onlineQuestions = onlineQuestions.map((q, index) => ({
          ...q,
          correct_option: index ? 'c' : 'b',
        }));
        assert.equal(
          (
            await call(
              'papers/[id]/questions',
              'PUT',
              { questions: onlineQuestions },
              { id: newOnline.id }
            )
          ).status,
          200
        );
        assert.equal(
          (await call('papers/[id]', 'PATCH', config, { id: newOnline.id })).status,
          200
        );
        newOnline = { ...newOnline, is_published: true };
        identity = otherTeacher;
        assert.equal(
          (await call('papers/[id]', 'GET', undefined, { id: newOnline.id })).status,
          404
        );
        assert.equal(
          (await call('papers/[id]', 'PATCH', config, { id: newOnline.id })).status,
          404
        );
      }
    );
    await t.test(
      'online starts are resumable across assigned groups and never disclose the key before submission',
      async () => {
        identity = alice;
        const preview = await session(groupA, newOnline);
        assert.equal(preview.body.questions.length, 0);
        const begun = await session(groupA, newOnline, 'POST');
        assert.equal(begun.status, 200);
        assert.equal(begun.body.questions.length, 2);
        assert.equal(JSON.stringify(begun.body).includes('correct_option'), false);
        assert.equal(
          (await session(groupB, newOnline, 'POST')).body.attempt.id,
          begun.body.attempt.id
        );
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM exam_attempts WHERE exam_id=${newOnline.id} AND student_id=${alice.id}`
          )[0].count,
          1
        );
        const saved = await session(groupA, newOnline, 'PUT', {
          answers: [
            { question_id: onlineQuestions[0].id, selected_option: 'b' },
            { question_id: onlineQuestions[1].id, selected_option: 'a' },
          ],
          score: 999,
        });
        assert.equal(saved.status, 200);
        const foreign = (
          await sql`SELECT id FROM questions WHERE exam_id=${legacy[0].id} LIMIT 1`
        )[0];
        assert.equal(
          (
            await session(groupA, newOnline, 'PUT', {
              answers: [{ question_id: foreign.id, selected_option: 'a' }],
            })
          ).status,
          400
        );
      }
    );
    await t.test(
      'submission grades on the server, is idempotent, and makes submitted results available for review',
      async () => {
        identity = alice;
        const result = await submit(groupA, newOnline, {
          score: 999,
          total_points: 999,
          is_graded: true,
        });
        assert.equal(result.status, 200);
        assert.equal(result.body.attempt.score, 1);
        assert.equal(result.body.attempt.total_points, 2);
        assert.equal(result.body.questions[0].correct_option, 'b');
        assert.equal(
          (await submit(groupB, newOnline)).body.attempt.submitted_at,
          result.body.attempt.submitted_at
        );
        assert.equal(
          (
            await session(groupA, newOnline, 'PUT', {
              answers: [{ question_id: onlineQuestions[1].id, selected_option: 'c' }],
            })
          ).status,
          409
        );
        const point = (await progress(groupA)).body.points.find(
          (point) => point.id === newOnline.id
        );
        assert.equal(point.combined_score, 1);
      }
    );
    await t.test(
      'Part I manual overrides can be cleared without changing original Part II marks',
      async () => {
        identity = teacher;
        const config = { ...newOnline, part2_max: 100, group_ids: [groupA.id, groupB.id] };
        assert.equal(
          (await call('papers/[id]', 'PATCH', config, { id: newOnline.id })).status,
          200
        );
        const secondOnly = await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part2_score: 5 },
          { id: newOnline.id }
        );
        assert.equal(secondOnly.status, 200);
        assert.equal(secondOnly.body.part1_score, 1);
        assert.equal(secondOnly.body.part2_score, 5);
        assert.equal(
          (
            await sql`SELECT part1_score FROM paper_marks WHERE paper_id=${newOnline.id} AND student_id=${alice.id}`
          )[0].part1_score,
          null
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part1_score: 2 },
              { id: newOnline.id }
            )
          ).status,
          200
        );
        identity = alice;
        let point = (await progress(groupA)).body.points.find((point) => point.id === newOnline.id);
        assert.equal(point.part1_score, 2);
        assert.equal(point.part2_score, 5);
        assert.equal(point.combined_score, 7);
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part1_score: null },
              { id: newOnline.id }
            )
          ).status,
          200
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part1_score: 1, part2_score: 101 },
              { id: newOnline.id }
            )
          ).status,
          400
        );
        identity = alice;
        point = (await progress(groupA)).body.points.find((point) => point.id === newOnline.id);
        assert.equal(point.part1_score, 1);
        assert.equal(point.part2_score, 5);
        assert.equal(point.combined_score, 6);
        assert.equal(point.combined_maximum, 102);
        identity = teacher;
        assert.equal(
          (await call('papers/[id]', 'DELETE', undefined, { id: newOnline.id })).status,
          409
        );
      }
    );
    await t.test(
      'physical marks validate ranges, retain zero, and clearing marks never deletes student accounts',
      async () => {
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part1_score: 51, part2_score: 0 },
              { id: physical.id }
            )
          ).status,
          400
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: bob.id, part1_score: 0 },
              { id: physical.id }
            )
          ).status,
          200
        );
        await sql`UPDATE paper_marks SET part2_score=30 WHERE paper_id=${physical.id} AND student_id=${bob.id}`;
        identity = bob;
        const point = (await progress(paperClass)).body.points.find(
          (point) => point.id === physical.id
        );
        assert.equal(point.combined_score, 30);
        assert.equal(point.combined_maximum, 100);
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: bob.id, part1_score: null },
              { id: physical.id }
            )
          ).status,
          200
        );
        assert.equal(
          Number(
            (
              await sql`SELECT part2_score FROM paper_marks WHERE paper_id=${physical.id} AND student_id=${bob.id}`
            )[0].part2_score
          ),
          30
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: bob.id, part2_score: null },
              { id: physical.id }
            )
          ).status,
          200
        );
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM paper_marks WHERE paper_id=${physical.id} AND student_id=${bob.id}`
          )[0].count,
          0
        );
        assert.equal(
          (await sql`SELECT count(*)::int AS count FROM users WHERE id=${bob.id}`)[0].count,
          1
        );
      }
    );
    await t.test(
      'mark entry identifies same-name accounts by email without exposing the roster to students',
      async () => {
        identity = teacher;
        const result = await call('papers/[id]/marks', 'GET', undefined, { id: physical.id });
        assert.equal(result.status, 200);
        assert.equal(
          result.body.marks.find((mark) => mark.student_id === alice.id).email,
          alice.email
        );
        identity = alice;
        assert.equal(
          (await call('papers/[id]/marks', 'GET', undefined, { id: physical.id })).status,
          403
        );
      }
    );
    await t.test('scheduled exams and expired timers are enforced on the server', async () => {
      identity = teacher;
      let timed = (
        await call(
          'papers',
          'POST',
          payload('online', [groupA.id], { title: 'Timed', duration_minutes: 1 })
        )
      ).body.paper;
      const detail = (await call('papers/[id]', 'GET', undefined, { id: timed.id })).body;
      const keyed = detail.questions.map((q) => ({ ...q, correct_option: 'a' }));
      await call('papers/[id]/questions', 'PUT', { questions: keyed }, { id: timed.id });
      const future = new Date(Date.now() + 600000).toISOString();
      await call(
        'papers/[id]',
        'PATCH',
        { ...timed, start_time: future, group_ids: [groupA.id], is_published: true },
        { id: timed.id }
      );
      identity = bob;
      assert.equal((await session(groupA, timed, 'POST')).status, 409);
      identity = teacher;
      await call(
        'papers/[id]',
        'PATCH',
        { ...timed, start_time: null, group_ids: [groupA.id], is_published: true },
        { id: timed.id }
      );
      identity = bob;
      assert.equal((await session(groupA, timed, 'POST')).status, 200);
      await session(groupA, timed, 'PUT', {
        answers: [{ question_id: keyed[0].id, selected_option: 'a' }],
      });
      await sql`UPDATE exam_attempts SET started_at=now()-interval '2 minutes' WHERE exam_id=${timed.id} AND student_id=${bob.id}`;
      const expired = await session(groupA, timed);
      assert.equal(expired.status, 200);
      assert.ok(expired.body.attempt.submitted_at);
      assert.equal(expired.body.attempt.score, 1);
    });
    await t.test(
      'editing the answer key recalculates online scores without changing physical marks',
      async () => {
        identity = teacher;
        onlineQuestions = onlineQuestions.map((q, index) => ({
          ...q,
          correct_option: index ? 'c' : 'a',
        }));
        assert.equal(
          (
            await call(
              'papers/[id]/questions',
              'PUT',
              { questions: onlineQuestions },
              { id: newOnline.id }
            )
          ).status,
          200
        );
        identity = alice;
        const point = (await progress(groupA)).body.points.find(
          (point) => point.id === newOnline.id
        );
        assert.equal(point.part1_score, 0);
        assert.equal(point.part2_score, 5);
        assert.equal(point.combined_score, 5);
      }
    );
    await t.test('Part I rejects PDFs and Part II PDF access is protected', async () => {
      identity = teacher;
      const invalid = new FormData();
      invalid.append('file', new Blob(['not a PDF'], { type: 'application/pdf' }), 'bad.pdf');
      assert.equal(
        (await call('papers/[id]/file', 'POST', invalid, { id: physical.id }, '?part=2')).status,
        400
      );
      const form = new FormData();
      form.append('file', new Blob(['%PDF-1.4\n'], { type: 'application/pdf' }), 'physical.pdf');
      assert.equal((await call('papers/[id]/file', 'POST', form, { id: physical.id })).status, 400);
      const uploaded = await call('papers/[id]/file', 'POST', form, { id: physical.id }, '?part=2');
      assert.equal(uploaded.status, 200);
      const fileId = uploaded.body.pdf_url.split('/')[3],
        getFile = load('app/api/files/[...slug]/route.ts').GET;
      const request = (id = fileId) =>
        getFile(new Request('http://localhost/api/files/' + id + '/physical.pdf'), {
          params: { slug: [id, 'physical.pdf'] },
        });
      identity = null;
      assert.equal((await request()).status, 401);
      identity = outsider;
      assert.equal((await request(fileId.toUpperCase())).status, 403);
      identity = alice;
      const response = await request();
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
    });
    await t.test(
      'physical Part I can store an answer key without changing its manually entered marks',
      async () => {
        identity = teacher;
        assert.equal(
          (await call('papers/[id]/questions', 'POST', { question_count: 2 }, { id: physical.id }))
            .status,
          200
        );
        assert.equal(
          (await call('papers/[id]/questions', 'POST', { question_count: 2 }, { id: physical.id }))
            .status,
          409
        );
        const detail = (await call('papers/[id]', 'GET', undefined, { id: physical.id })).body;
        assert.equal(detail.questions.length, 2);
        const keyed = detail.questions.map((question) => ({ ...question, correct_option: 'a' }));
        assert.equal(
          (await call('papers/[id]/questions', 'PUT', { questions: keyed }, { id: physical.id }))
            .status,
          200
        );
        assert.equal(
          Number(
            (
              await sql`SELECT part1_score FROM paper_marks WHERE paper_id=${physical.id} AND student_id=${alice.id}`
            )[0].part1_score
          ),
          20
        );
      }
    );
    await t.test(
      'Part II PDFs upload independently, keep private versions, and enforce ownership and deadlines',
      async () => {
        identity = teacher;
        const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString(),
          later = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
        const body = payload('physical', [groupA.id], {
          title: 'Mixed upload paper',
          part2_max: 50,
          part2_delivery_mode: 'online',
          start_time: ago(180),
          end_time: ago(120),
          part2_start_time: ago(60),
          part2_end_time: later(60),
        });
        const mixed = (await call('papers', 'POST', body)).body.paper;
        const upload = (method = 'GET', form) =>
          call('workspaces/[id]/papers/[paperId]/part2', method, form, context(groupA, mixed));
        const pdf = () => {
          const form = new FormData();
          form.append(
            'file',
            new Blob(['%PDF-1.4\nstudent answers'], { type: 'application/pdf' }),
            'my answers.pdf'
          );
          return form;
        };
        identity = alice;
        const bad = new FormData();
        bad.append('file', new Blob(['invalid'], { type: 'application/pdf' }), 'bad.pdf');
        assert.equal((await upload('POST', bad)).status, 400);
        const first = await upload('POST', pdf());
        assert.equal(first.status, 200);
        assert.ok(first.body.submission.file_id);
        assert.equal((await upload('POST', pdf())).status, 200);
        assert.equal((await upload()).body.submissions.length, 2);
        assert.equal(
          (await sql`SELECT count(*)::int AS count FROM exam_attempts WHERE exam_id=${mixed.id}`)[0]
            .count,
          0
        );
        const fileId = first.body.submission.file_id,
          getFile = load('app/api/files/[...slug]/route.ts').GET;
        const readFile = () =>
          getFile(new Request('http://localhost/api/files/' + fileId + '/my_answers.pdf'), {
            params: { slug: [fileId.toUpperCase(), 'my_answers.pdf'] },
          });
        assert.equal((await readFile()).status, 200);
        identity = bob;
        assert.equal((await readFile()).status, 403);
        assert.equal((await upload()).body.submissions.length, 0);
        identity = null;
        assert.equal((await readFile()).status, 401);
        identity = otherTeacher;
        assert.equal((await readFile()).status, 403);
        assert.equal(
          (await call('papers/[id]/submissions', 'GET', undefined, { id: mixed.id })).status,
          404
        );
        identity = teacher;
        assert.equal((await readFile()).status, 200);
        assert.equal(
          (await call('papers/[id]/submissions', 'GET', undefined, { id: mixed.id })).body
            .submissions.length,
          2
        );
        assert.equal(
          (await call('papers/[id]', 'DELETE', undefined, { id: mixed.id })).status,
          409
        );
        await sql`UPDATE papers SET part2_start_time=${ago(120)},part2_end_time=${ago(30)} WHERE id=${mixed.id}`;
        const before = (await sql`SELECT count(*)::int AS count FROM stored_files`)[0].count;
        identity = alice;
        assert.equal((await upload('POST', pdf())).status, 409);
        assert.equal((await readFile()).status, 200);
        assert.equal((await sql`SELECT count(*)::int AS count FROM stored_files`)[0].count, before);
        await sql`UPDATE papers SET part2_start_time=${later(30)},part2_end_time=${later(60)} WHERE id=${mixed.id}`;
        assert.equal((await upload('POST', pdf())).status, 409);
        await sql`DELETE FROM student_group_members WHERE group_id=${groupA.id} AND student_id=${alice.id}`;
        assert.equal((await upload()).status, 404);
        assert.equal((await readFile()).status, 403);
        await sql`INSERT INTO student_group_members (group_id,student_id) VALUES (${groupA.id},${alice.id})`;
      }
    );
    await t.test(
      'removing a membership revokes the group workspace and retains attempts and answers',
      async () => {
        identity = teacher;
        await groupChange(outsider, []);
        identity = outsider;
        assert.equal((await session(groupB, newOnline)).status, 404);
        assert.equal(
          (await call('workspaces/[id]', 'GET', undefined, { id: groupB.id })).status,
          404
        );
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM exam_attempts WHERE exam_id=${newOnline.id} AND student_id=${alice.id}`
          )[0].count,
          1
        );
      }
    );
    await t.test(
      'Part I delivery edits keep submitted attempts, answer keys, scores and Part II settings',
      async () => {
        identity = teacher;
        const original = (await call('papers/[id]', 'GET', undefined, { id: newOnline.id })).body;
        const attemptsBefore =
          await sql`SELECT * FROM exam_attempts WHERE exam_id=${newOnline.id} ORDER BY id`;
        const answersBefore =
          await sql`SELECT s.* FROM student_answers s JOIN exam_attempts a ON a.id=s.attempt_id WHERE a.exam_id=${newOnline.id} ORDER BY s.id`;
        const config = {
          ...original.paper,
          group_ids: [groupA.id, groupB.id],
          delivery_mode: 'physical',
          is_published: true,
        };
        const switched = await call('papers/[id]', 'PATCH', config, { id: newOnline.id });
        assert.equal(switched.status, 200);
        assert.equal(switched.body.paper.delivery_mode, 'physical');
        assert.equal(switched.body.paper.part2_delivery_mode, original.paper.part2_delivery_mode);
        assert.deepEqual(
          await sql`SELECT * FROM exam_attempts WHERE exam_id=${newOnline.id} ORDER BY id`,
          attemptsBefore
        );
        assert.deepEqual(
          await sql`SELECT s.* FROM student_answers s JOIN exam_attempts a ON a.id=s.attempt_id WHERE a.exam_id=${newOnline.id} ORDER BY s.id`,
          answersBefore
        );
        const detail = (await call('papers/[id]', 'GET', undefined, { id: newOnline.id })).body;
        assert.equal(detail.attempts.length, 1);
        assert.equal(detail.questions.length, 2);
        assert.equal(
          (
            await call(
              'papers/[id]/questions',
              'PUT',
              {
                questions: detail.questions.map((q, index) => ({
                  ...q,
                  correct_option: index ? q.correct_option : null,
                })),
              },
              { id: newOnline.id }
            )
          ).status,
          400
        );
        identity = alice;
        assert.equal((await session(groupA, newOnline)).status, 200);
        assert.equal(
          (await progress(groupA)).body.points.find((point) => point.id === newOnline.id)
            .part1_score,
          attemptsBefore[0].score
        );
        identity = bob;
        assert.equal((await session(groupA, newOnline, 'POST')).status, 400);
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...config, delivery_mode: 'online' },
              { id: newOnline.id }
            )
          ).status,
          200
        );
      }
    );
    await t.test(
      'a saved online attempt remains resumable when future Part I delivery becomes physical',
      async () => {
        identity = teacher;
        const body = payload('online', [groupA.id], {
          title: 'Delivery change with active attempt',
        });
        const fresh = (await call('papers', 'POST', body)).body.paper;
        const detail = (await call('papers/[id]', 'GET', undefined, { id: fresh.id })).body;
        const keyed = detail.questions.map((q) => ({ ...q, correct_option: 'a' }));
        await call('papers/[id]/questions', 'PUT', { questions: keyed }, { id: fresh.id });
        await call(
          'papers/[id]',
          'PATCH',
          { ...fresh, group_ids: [groupA.id], is_published: true },
          { id: fresh.id }
        );
        identity = alice;
        const begun = await session(groupA, fresh, 'POST');
        assert.equal(begun.status, 200);
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...fresh, group_ids: [groupA.id], delivery_mode: 'physical', is_published: true },
              { id: fresh.id }
            )
          ).status,
          200
        );
        identity = bob;
        assert.equal((await session(groupA, fresh, 'POST')).status, 400);
        identity = alice;
        assert.equal((await session(groupA, fresh, 'POST')).body.attempt.id, begun.body.attempt.id);
        assert.equal(
          (
            await session(groupA, fresh, 'PUT', {
              answers: [{ question_id: keyed[0].id, selected_option: 'a' }],
            })
          ).status,
          200
        );
        const completed = await submit(groupA, fresh);
        assert.equal(completed.status, 200);
        assert.equal(completed.body.attempt.score, 1);
        assert.equal(
          (await progress(groupA)).body.points.find((point) => point.id === fresh.id).part1_score,
          1
        );
      }
    );
    await t.test(
      'physical Part I becomes online with its existing marks and independent Part II retained',
      async () => {
        identity = teacher;
        const fresh = (
          await call(
            'papers',
            'POST',
            payload('physical', [groupA.id], {
              title: 'Physical to online',
              part2_delivery_mode: 'online',
              part2_start_time: '2027-04-01T04:00:00Z',
              part2_end_time: '2027-04-01T06:00:00Z',
            })
          )
        ).body.paper;
        await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part1_score: 17 },
          { id: fresh.id }
        );
        const converted = await call(
          'papers/[id]',
          'PATCH',
          {
            ...fresh,
            delivery_mode: 'online',
            question_count: 50,
            group_ids: [groupA.id],
            is_published: true,
          },
          { id: fresh.id }
        );
        assert.equal(converted.status, 200);
        assert.equal(converted.body.paper.delivery_mode, 'online');
        assert.equal(converted.body.paper.is_published, false);
        assert.equal(converted.body.paper.question_count, 50);
        assert.equal(converted.body.paper.part1_max, 50);
        assert.equal(converted.body.paper.part2_delivery_mode, 'online');
        assert.equal(converted.body.paper.part2_start_time, fresh.part2_start_time);
        assert.equal(
          Number(
            (
              await sql`SELECT part1_score FROM paper_marks WHERE paper_id=${fresh.id} AND student_id=${alice.id}`
            )[0].part1_score
          ),
          17
        );
        const restored = await call(
          'papers/[id]',
          'PATCH',
          {
            ...converted.body.paper,
            group_ids: [groupA.id],
            delivery_mode: 'physical',
            is_published: true,
          },
          { id: fresh.id }
        );
        assert.equal(restored.status, 200);
        assert.equal(restored.body.paper.question_count, 50);
      }
    );
    await t.test(
      'paper setup cannot change either part maximum while Student marks can record both parts',
      async () => {
        identity = teacher;
        const detail = (await call('papers/[id]', 'GET', undefined, { id: physical.id })).body
          .paper;
        const config = { ...detail, group_ids: detail.groups.map((group) => group.id) };
        assert.equal(
          (await call('papers/[id]', 'PATCH', { ...config, part1_max: 51 }, { id: physical.id }))
            .status,
          400
        );
        assert.equal(
          (await call('papers/[id]', 'PATCH', { ...config, part2_max: 70 }, { id: physical.id }))
            .status,
          400
        );
        const fresh = (
          await call(
            'papers',
            'POST',
            payload('physical', [groupA.id], { title: 'Teacher grades both parts' })
          )
        ).body.paper;
        let written = await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part1_score: 0, part2_score: 60 },
          { id: fresh.id }
        );
        assert.equal(written.status, 200);
        assert.equal(written.body.part1_score, 0);
        assert.equal(written.body.part2_score, 60);
        written = await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part2_score: 0 },
          { id: fresh.id }
        );
        assert.equal(written.status, 200);
        assert.equal(written.body.part1_score, 0);
        assert.equal(written.body.part2_score, 0);
        identity = alice;
        let point = (await progress(groupA)).body.points.find((point) => point.id === fresh.id);
        assert.equal(point.part2_score, 0);
        assert.equal(point.combined_score, 0);
        assert.equal(point.combined_maximum, 150);
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part1_score: 50, part2_score: 100 },
              { id: fresh.id }
            )
          ).status,
          403
        );
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: outsider.id, part2_score: 10 },
              { id: fresh.id }
            )
          ).status,
          403
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part2_score: 101 },
              { id: fresh.id }
            )
          ).status,
          400
        );
        assert.equal(
          (await call('papers/[id]/marks', 'PUT', { student_id: alice.id }, { id: fresh.id }))
            .status,
          400
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part1_score: null },
              { id: fresh.id }
            )
          ).status,
          200
        );
        const kept = (
          await call('papers/[id]/marks', 'GET', undefined, { id: fresh.id })
        ).body.marks.find((mark) => mark.student_id === alice.id);
        assert.equal(kept.part1_score, null);
        assert.equal(kept.part2_score, 0);
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'PUT',
              { student_id: alice.id, part2_score: null },
              { id: fresh.id }
            )
          ).status,
          200
        );
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM paper_marks WHERE paper_id=${fresh.id} AND student_id=${alice.id}`
          )[0].count,
          0
        );
        identity = otherTeacher;
        assert.equal(
          (await call('papers/[id]/marks', 'GET', undefined, { id: fresh.id })).status,
          404
        );
      }
    );
    await t.test(
      'mark roster includes every group member beyond 200 and students without any attempt or score',
      async () => {
        identity = teacher;
        const group = (await call('groups', 'POST', { name: 'Full mark roster' })).body.group;
        const fresh = (
          await call(
            'papers',
            'POST',
            payload('physical', [group.id], { title: 'All group students' })
          )
        ).body.paper;
        await sql`INSERT INTO users (email,password_hash,full_name,role)
     SELECT 'full-roster-'||n||'@test.local','test-hash','Roster student '||lpad(n::text,3,'0'),'student' FROM generate_series(1,205) n`;
        await sql`INSERT INTO student_group_members (group_id,student_id) SELECT ${group.id}::uuid,id FROM users WHERE email LIKE 'full-roster-%@test.local'`;
        const roster = await call('papers/[id]/marks', 'GET', undefined, { id: fresh.id });
        assert.equal(roster.status, 200);
        assert.equal(roster.body.marks.length, 205);
        assert.equal(new Set(roster.body.marks.map((mark) => mark.student_id)).size, 205);
        assert.ok(
          roster.body.marks.every((mark) => mark.part1_score === null && mark.part2_score === null)
        );
        assert.equal(roster.body.marks[204].full_name, 'Roster student 205');
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'GET',
              undefined,
              { id: fresh.id },
              `?group_id=${group.id}`
            )
          ).body.marks.length,
          205
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'GET',
              undefined,
              { id: fresh.id },
              `?group_id=${term.id}`
            )
          ).status,
          404
        );
        assert.equal(
          (
            await call(
              'papers/[id]/marks',
              'GET',
              undefined,
              { id: fresh.id },
              '?q=Roster%20student%20205'
            )
          ).body.marks.length,
          1
        );
        assert.equal(
          (await call('papers/[id]/marks', 'GET', undefined, { id: sharedPhysical.id })).body.marks
            .length,
          2
        );
      }
    );
    for (const mode of ['physical', 'online'])
      await t.test(
        `Part II-only ${mode} papers publish, accept teacher marks, and release correct class results`,
        async () => {
          identity = teacher;
          const config = payload('online', [groupA.id, groupB.id], {
            title: `Part II only ${mode}`,
            part1_max: 0,
            part2_max: 100,
            part2_delivery_mode: mode,
            question_count: 0,
          });
          const response = await call('papers', 'POST', config);
          assert.equal(response.status, 200);
          const paper = response.body.paper;
          assert.equal(paper.part1_max, 0);
          assert.equal(paper.is_published, true);
          assert.equal(paper.question_count, 0);
          assert.equal(
            (
              await call(
                'papers/[id]',
                'PATCH',
                { ...config, title: config.title + ' edited' },
                { id: paper.id }
              )
            ).status,
            200
          );
          assert.equal(
            (await call('papers/[id]/questions', 'POST', { question_count: 10 }, { id: paper.id }))
              .status,
            400
          );
          const roster = await call('papers/[id]/marks', 'GET', undefined, { id: paper.id });
          assert.equal(roster.body.marks.length, 2);
          assert.equal(
            (
              await call(
                'papers/[id]/marks',
                'PUT',
                { student_id: alice.id, part1_score: 0 },
                { id: paper.id }
              )
            ).status,
            400
          );
          assert.equal(
            (
              await call(
                'papers/[id]/marks',
                'PUT',
                { student_id: alice.id, part2_score: 70 },
                { id: paper.id }
              )
            ).status,
            200
          );
          assert.equal(
            (
              await call(
                'papers/[id]/marks',
                'PUT',
                { student_id: bob.id, part2_score: 0 },
                { id: paper.id }
              )
            ).status,
            200
          );
          await assert.rejects(
            async () =>
              sql`INSERT INTO paper_marks (paper_id,student_id,part1_score) VALUES (${paper.id},${alice.id},0)`
          );
          await assert.rejects(
            async () =>
              sql`INSERT INTO exam_attempts (exam_id,student_id) VALUES (${paper.id},${alice.id})`
          );
          identity = alice;
          assert.equal((await session(groupA, paper)).status, 400);
          assert.equal((await session(groupA, paper, 'POST')).status, 400);
          assert.equal((await submit(groupA, paper)).status, 400);
          const workspace = await call('workspaces/[id]', 'GET', undefined, { id: groupA.id });
          const listed = workspace.body.papers.find((item) => item.id === paper.id);
          assert.equal(listed.part1_max, 0);
          assert.equal(listed.part2_score, 70);
          const point = (await progress(groupA)).body.points.find((item) => item.id === paper.id);
          assert.equal(point.part1_score, null);
          assert.equal(point.part1_count, 0);
          assert.equal(point.part1_released, false);
          assert.equal(point.part2_count, 2);
          assert.equal(point.part2_average, 35);
          assert.equal(point.combined_score, 70);
          assert.equal(point.combined_maximum, 100);
          const { getReleasedResults, percentage } = load('lib/progress.ts');
          assert.deepEqual(
            getReleasedResults([point]).map((result) => result.part),
            ['part2']
          );
          assert.equal(percentage(0, 0), null);
          const top = await call(
            'workspaces/[id]/top-performers',
            'GET',
            undefined,
            { id: groupA.id },
            `?paper_id=${paper.id}&part=overall`
          );
          assert.equal(top.body.performers.length, 2);
          assert.equal(top.body.performers[0].score, 70);
          assert.equal(top.body.performers[1].score, 0);
          const result = (await call('student/dashboard')).body.progress.find(
            (item) => item.id === paper.id
          );
          assert.equal(result.maximum, 100);
          assert.equal(result.complete, true);
          assert.equal(result.part_label, 'Part II');
          assert.equal(
            (
              await call(
                'papers/[id]/marks',
                'PUT',
                { student_id: alice.id, part2_score: 100 },
                { id: paper.id }
              )
            ).status,
            403
          );
          identity = teacher;
          assert.equal(
            (
              await call(
                'papers/[id]/marks',
                'PUT',
                { student_id: alice.id, part2_score: null },
                { id: paper.id }
              )
            ).status,
            200
          );
          assert.equal(
            (
              await sql`SELECT count(*)::int AS count FROM paper_marks WHERE paper_id=${paper.id} AND student_id=${alice.id}`
            )[0].count,
            0
          );
        }
      );
    await t.test('Part II-only online PDF submission never starts or requires Part I', async () => {
      identity = teacher;
      const config = payload('physical', [groupA.id], {
        title: 'Standalone Part II upload',
        part1_max: 0,
        part2_max: 100,
        part2_delivery_mode: 'online',
        part2_start_time: new Date(Date.now() - 60000).toISOString(),
        part2_end_time: new Date(Date.now() + 60000).toISOString(),
      });
      const paper = (await call('papers', 'POST', config)).body.paper;
      const pdf = () => {
        const form = new FormData();
        form.append(
          'file',
          new Blob(['%PDF-1.4\nstandalone answer'], { type: 'application/pdf' }),
          'part-ii.pdf'
        );
        return form;
      };
      assert.equal((await call('papers/[id]/file', 'POST', pdf(), { id: paper.id })).status, 400);
      assert.equal(
        (await call('papers/[id]/file', 'POST', pdf(), { id: paper.id }, '?part=2')).status,
        200
      );
      identity = alice;
      const upload = () =>
        call('workspaces/[id]/papers/[paperId]/part2', 'POST', pdf(), context(groupA, paper));
      assert.equal((await upload()).status, 200);
      assert.equal(
        (await sql`SELECT count(*)::int AS count FROM exam_attempts WHERE exam_id=${paper.id}`)[0]
          .count,
        0
      );
      assert.equal(
        (await sql`SELECT count(*)::int AS count FROM questions WHERE exam_id=${paper.id}`)[0]
          .count,
        0
      );
      assert.equal(
        (
          await call(
            'workspaces/[id]/papers/[paperId]/part2',
            'GET',
            undefined,
            context(groupA, paper)
          )
        ).body.availability,
        'open'
      );
      identity = outsider;
      assert.equal((await upload()).status, 404);
      await sql`UPDATE papers SET part2_start_time=now()-interval '2 hours',part2_end_time=now()-interval '1 hour' WHERE id=${paper.id}`;
      identity = alice;
      assert.equal((await upload()).status, 409);
      identity = teacher;
      assert.equal(
        (
          await call(
            'papers/[id]/marks',
            'PUT',
            { student_id: alice.id, part2_score: 85 },
            { id: paper.id }
          )
        ).status,
        200
      );
    });
    await t.test(
      'including and excluding Part I preserves question banks and protects all recorded history',
      async () => {
        identity = teacher;
        const config = payload('online', [groupA.id], {
          title: 'Optional Part I key preservation',
          part2_max: 100,
          is_published: false,
        });
        const paper = (await call('papers', 'POST', config)).body.paper;
        const questions = await sql`SELECT * FROM questions WHERE exam_id=${paper.id} ORDER BY id`;
        const disabled = await call(
          'papers/[id]',
          'PATCH',
          { ...config, part1_max: 0, is_published: true },
          { id: paper.id }
        );
        assert.equal(disabled.status, 200);
        assert.equal(disabled.body.paper.part1_max, 0);
        assert.equal(disabled.body.paper.is_published, true);
        assert.deepEqual(
          await sql`SELECT * FROM questions WHERE exam_id=${paper.id} ORDER BY id`,
          questions
        );
        assert.equal(
          (
            await call(
              'papers/[id]/questions',
              'PUT',
              { questions: questions.map((q) => ({ ...q, correct_option: 'a' })) },
              { id: paper.id }
            )
          ).status,
          400
        );
        const enabled = await call(
          'papers/[id]',
          'PATCH',
          { ...config, is_published: true },
          { id: paper.id }
        );
        assert.equal(enabled.status, 200);
        assert.equal(enabled.body.paper.is_published, false);
        assert.equal(enabled.body.paper.part1_max, 2);
        const detail = (await call('papers/[id]', 'GET', undefined, { id: physical.id })).body
          .paper;
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...detail, group_ids: detail.groups.map((group) => group.id), part1_max: 0 },
              { id: physical.id }
            )
          ).status,
          409
        );
        const online = (await call('papers/[id]', 'GET', undefined, { id: newOnline.id })).body
          .paper;
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...online, group_ids: [groupA.id, groupB.id], part1_max: 0, part2_max: 100 },
              { id: newOnline.id }
            )
          ).status,
          409
        );
        await assert.rejects(
          async () => sql`UPDATE papers SET part1_max=0,part2_max=100 WHERE id=${newOnline.id}`
        );
        await assert.rejects(
          async () => sql`UPDATE papers SET part1_max=0 WHERE id=${physical.id}`
        );
        assert.equal(
          (
            await call(
              'papers',
              'POST',
              payload('physical', [groupA.id], { part1_max: 0, part2_max: 0 })
            )
          ).status,
          400
        );
        await assert.rejects(
          async () =>
            sql`INSERT INTO papers (teacher_id,title,part1_max,part2_max) VALUES (${teacher.id},'No included parts',0,0)`
        );
      }
    );
    await t.test(
      'ZIP images replace only an empty answer sheet, preserving groups and independent Part II',
      async () => {
        identity = teacher;
        const config = payload('online', [groupA.id, groupB.id], {
          title: 'ZIP question images',
          part2_max: 100,
          part2_delivery_mode: 'online',
          part2_start_time: '2027-02-01T03:00:00Z',
          part2_end_time: '2027-02-01T05:00:00Z',
        });
        const fresh = (await call('papers', 'POST', config)).body.paper;
        await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part2_score: 73 },
          { id: fresh.id }
        );
        const entries = [
          ['nested/10-5.png', pixelPng],
          ['nested/Q2_b.png', pixelPng],
          ['1-3.png', pixelPng],
          ['notes.txt', 'Notes'],
          ['__MACOSX/._1-3.png', 'metadata'],
        ];
        const response = await call(
          'papers/[id]/questions/import',
          'POST',
          await mcqZip(entries, { custom_answers: JSON.stringify({ 2: 'a' }) }),
          { id: fresh.id }
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.imported, 3);
        assert.deepEqual(response.body.ignoredFiles, ['notes.txt']);
        const paper = response.body.paper;
        assert.equal(paper.part1_max, 3);
        assert.equal(paper.question_count, 3);
        assert.equal(paper.part2_max, 100);
        assert.equal(paper.part2_delivery_mode, 'online');
        assert.equal(Date.parse(paper.part2_start_time), Date.parse(config.part2_start_time));
        assert.deepEqual(
          paper.groups.map((group) => group.id).sort(),
          [groupA.id, groupB.id].sort()
        );
        assert.equal(paper.is_published, false);
        const questions = (await call('papers/[id]', 'GET', undefined, { id: fresh.id })).body
          .questions;
        assert.deepEqual(
          questions.map((q) => q.question_text),
          ['Question 1', 'Question 2', 'Question 10']
        );
        assert.deepEqual(
          questions.map((q) => q.correct_option),
          ['c', 'a', 'e']
        );
        assert.ok(questions.every((q) => q.image_url && q.points === 1));
        assert.ok(
          questions.every((q) => /\/question-\d+\.png$/.test(q.image_url)),
          'Student image URLs must not contain the answer-bearing ZIP filenames.'
        );
        assert.equal(
          Number(
            (
              await sql`SELECT part2_score FROM paper_marks WHERE paper_id=${fresh.id} AND student_id=${alice.id}`
            )[0].part2_score
          ),
          73
        );
        const fileId = questions[0].image_url.split('/')[3],
          getFile = load('app/api/files/[...slug]/route.ts').GET;
        const image = () =>
          getFile(new Request('http://localhost' + questions[0].image_url), {
            params: { slug: [fileId, '1-3.png'] },
          });
        assert.equal((await image()).status, 200);
        identity = null;
        assert.equal((await image()).status, 401);
        identity = alice;
        assert.equal((await image()).status, 403);
        identity = teacher;
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...paper, group_ids: [groupA.id, groupB.id], is_published: true },
              { id: paper.id }
            )
          ).status,
          200
        );
        identity = alice;
        const started = await session(groupA, paper, 'POST');
        assert.equal(started.status, 200);
        assert.equal(started.body.questions.length, 3);
        assert.equal(JSON.stringify(started.body).includes('correct_option'), false);
        assert.equal((await image()).status, 200);
        const values = questions.map((q) => ({
          question_id: q.id,
          selected_option: q.correct_option,
        }));
        assert.equal((await session(groupA, paper, 'PUT', { answers: values })).status, 200);
        const completed = await submit(groupA, paper);
        assert.equal(completed.body.attempt.score, 3);
        assert.equal(completed.body.attempt.total_points, 3);
        const before = await sql`SELECT * FROM questions WHERE exam_id=${paper.id} ORDER BY id`;
        identity = teacher;
        const appended = await call(
          'papers/[id]/questions/import',
          'POST',
          await mcqZip(undefined, { mode: 'append' }),
          { id: paper.id }
        );
        assert.equal(appended.status, 200);
        assert.equal(appended.body.paper.part1_max, 3);
        assert.deepEqual(
          await sql`SELECT * FROM questions WHERE exam_id=${paper.id} AND id=ANY(${before.map((q) => q.id)}::uuid[]) ORDER BY id`,
          before
        );
      }
    );
    await t.test(
      'appending ZIP questions keeps authored questions, caps the paper at 200, and never overwrites original results',
      async () => {
        identity = teacher;
        const fresh = (
          await call('papers', 'POST', payload('online', [groupA.id], { title: 'Append ZIP' }))
        ).body.paper;
        assert.equal(
          (await call('papers/[id]/questions/import', 'POST', await mcqZip(), { id: fresh.id }))
            .status,
          200
        );
        const before =
          await sql`SELECT * FROM questions WHERE exam_id=${fresh.id} AND NOT is_archived ORDER BY order_index`;
        const count = Number((await sql`SELECT count(*) AS count FROM stored_files`)[0].count);
        assert.equal(
          (await call('papers/[id]/questions/import', 'POST', await mcqZip(), { id: fresh.id }))
            .status,
          409
        );
        assert.equal(
          Number((await sql`SELECT count(*) AS count FROM stored_files`)[0].count),
          count
        );
        const appended = await call(
          'papers/[id]/questions/import',
          'POST',
          await mcqZip([['3-1.png', pixelPng]], { mode: 'append' }),
          { id: fresh.id }
        );
        assert.equal(appended.status, 200);
        assert.equal(appended.body.paper.question_count, 3);
        assert.equal(appended.body.paper.part1_max, 3);
        assert.deepEqual(
          (
            await sql`SELECT * FROM questions WHERE exam_id=${fresh.id} AND NOT is_archived ORDER BY order_index`
          ).slice(0, 2),
          before
        );
        const full = (
          await call(
            'papers',
            'POST',
            payload('online', [groupA.id], { title: 'Full question set', question_count: 200 })
          )
        ).body.paper;
        const fullBefore = await sql`SELECT * FROM questions WHERE exam_id=${full.id} ORDER BY id`;
        assert.equal(
          (
            await call(
              'papers/[id]/questions/import',
              'POST',
              await mcqZip([['201-1.png', pixelPng]], { mode: 'append' }),
              { id: full.id }
            )
          ).status,
          409
        );
        assert.deepEqual(
          await sql`SELECT * FROM questions WHERE exam_id=${full.id} ORDER BY id`,
          fullBefore
        );
      }
    );
    await t.test(
      'ZIP imports require the owning teacher and Part I; physical marks and online zero grades are retained',
      async () => {
        identity = teacher;
        const physicalPaper = (
          await call(
            'papers',
            'POST',
            payload('physical', [groupA.id], { title: 'Physical ZIP reference' })
          )
        ).body.paper;
        await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part1_score: 0, part2_score: 80 },
          { id: physicalPaper.id }
        );
        const imported = await call('papers/[id]/questions/import', 'POST', await mcqZip(), {
          id: physicalPaper.id,
        });
        assert.equal(imported.status, 200);
        assert.equal(imported.body.paper.part1_max, 50);
        const [mark] =
          await sql`SELECT * FROM paper_marks WHERE paper_id=${physicalPaper.id} AND student_id=${alice.id}`;
        assert.equal(Number(mark.part1_score), 0);
        assert.equal(Number(mark.part2_score), 80);
        const online = (
          await call('papers', 'POST', payload('online', [groupA.id], { title: 'Keep zero grade' }))
        ).body.paper;
        await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part1_score: 0 },
          { id: online.id }
        );
        assert.equal(
          (await call('papers/[id]/questions/import', 'POST', await mcqZip(), { id: online.id }))
            .status,
          200
        );
        assert.equal(
          Number(
            (
              await sql`SELECT part1_score FROM paper_marks WHERE paper_id=${online.id} AND student_id=${alice.id}`
            )[0].part1_score
          ),
          0
        );
        const onlySecond = (
          await call(
            'papers',
            'POST',
            payload('physical', [groupA.id], { part1_max: 0, part2_max: 100 })
          )
        ).body.paper;
        assert.equal(
          (
            await call('papers/[id]/questions/import', 'POST', await mcqZip(), {
              id: onlySecond.id,
            })
          ).status,
          400
        );
        identity = otherTeacher;
        assert.equal(
          (
            await call('papers/[id]/questions/import', 'POST', await mcqZip(), {
              id: physicalPaper.id,
            })
          ).status,
          404
        );
        identity = alice;
        assert.equal(
          (
            await call('papers/[id]/questions/import', 'POST', await mcqZip(), {
              id: physicalPaper.id,
            })
          ).status,
          403
        );
        identity = null;
        assert.equal(
          (
            await call('papers/[id]/questions/import', 'POST', await mcqZip(), {
              id: physicalPaper.id,
            })
          ).status,
          401
        );
      }
    );
    await t.test(
      'invalid ZIPs, duplicate questions, invalid images and invalid answer corrections make no changes',
      async () => {
        identity = teacher;
        const fresh = (
          await call('papers', 'POST', payload('online', [groupA.id], { title: 'Validate ZIP' }))
        ).body.paper;
        const before = await sql`SELECT * FROM questions WHERE exam_id=${fresh.id} ORDER BY id`;
        const files = Number((await sql`SELECT count(*) AS count FROM stored_files`)[0].count);
        const corrupt = new FormData();
        corrupt.append('file', new Blob(['not zip']), 'bad.zip');
        assert.equal(
          (await call('papers/[id]/questions/import', 'POST', corrupt, { id: fresh.id })).status,
          400
        );
        for (const entries of [
          [['notes.txt', 'No images']],
          [
            ['1-1.png', pixelPng],
            ['other/Q1_b.png', pixelPng],
          ],
          [['1-1.png', 'invalid image']],
          [['0-1.png', pixelPng]],
        ])
          assert.equal(
            (
              await call('papers/[id]/questions/import', 'POST', await mcqZip(entries), {
                id: fresh.id,
              })
            ).status,
            400
          );
        for (const custom_answers of ['invalid', '[]', '{"1":"x"}', '{"100":"a"}'])
          assert.equal(
            (
              await call(
                'papers/[id]/questions/import',
                'POST',
                await mcqZip(undefined, { custom_answers }),
                { id: fresh.id }
              )
            ).status,
            400
          );
        const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
        pixelPng.copy(oversized);
        assert.equal(
          (
            await call(
              'papers/[id]/questions/import',
              'POST',
              await mcqZip([['1-1.png', oversized]]),
              { id: fresh.id }
            )
          ).status,
          400
        );
        assert.deepEqual(
          await sql`SELECT * FROM questions WHERE exam_id=${fresh.id} ORDER BY id`,
          before
        );
        assert.equal(
          Number((await sql`SELECT count(*) AS count FROM stored_files`)[0].count),
          files
        );
      }
    );
    await t.test(
      'a failed ZIP import rolls back images, questions and maximums together',
      async () => {
        identity = teacher;
        const fresh = (
          await call(
            'papers',
            'POST',
            payload('online', [groupA.id], { title: 'Atomic ZIP import' })
          )
        ).body.paper;
        const before = await sql`SELECT * FROM questions WHERE exam_id=${fresh.id} ORDER BY id`;
        const files = Number((await sql`SELECT count(*) AS count FROM stored_files`)[0].count);
        await database.exec(`CREATE FUNCTION reject_zip_test_image() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.file_name='question-2.png' THEN RAISE EXCEPTION 'Simulated image storage failure' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$;
    CREATE TRIGGER reject_zip_test_image BEFORE INSERT ON stored_files FOR EACH ROW EXECUTE FUNCTION reject_zip_test_image();`);
        try {
          assert.equal(
            (await call('papers/[id]/questions/import', 'POST', await mcqZip(), { id: fresh.id }))
              .status,
            400
          );
        } finally {
          await database.exec(
            'DROP TRIGGER reject_zip_test_image ON stored_files; DROP FUNCTION reject_zip_test_image();'
          );
        }
        assert.deepEqual(
          await sql`SELECT * FROM questions WHERE exam_id=${fresh.id} ORDER BY id`,
          before
        );
        assert.equal(
          Number((await sql`SELECT count(*) AS count FROM stored_files`)[0].count),
          files
        );
        assert.equal(
          Number((await sql`SELECT part1_max FROM papers WHERE id=${fresh.id}`)[0].part1_max),
          fresh.part1_max
        );
      }
    );
    async function editablePaper(title, extra = {}) {
      identity = teacher;
      const config = payload('online', [groupA.id], { title, question_count: 3, ...extra });
      const fresh = (await call('papers', 'POST', config)).body.paper;
      const initial = (await call('papers/[id]', 'GET', undefined, { id: fresh.id })).body;
      const keyed = await call(
        'papers/[id]/questions',
        'PUT',
        { questions: initial.questions.map((q) => ({ ...q, correct_option: 'a' })) },
        { id: fresh.id }
      );
      assert.equal(keyed.status, 200);
      assert.equal(
        (
          await call(
            'papers/[id]',
            'PATCH',
            { ...keyed.body.paper, group_ids: [groupA.id], is_published: true },
            { id: fresh.id }
          )
        ).status,
        200
      );
      return (await call('papers/[id]', 'GET', undefined, { id: fresh.id })).body;
    }
    const saveSet = (paper, questions, extra = {}) =>
      call(
        'papers/[id]/questions',
        'PUT',
        { replace_all: true, expected_revision: paper.questions_revision, questions, ...extra },
        { id: paper.id }
      );
    const imageForm = (name = 'question.png', content = pixelPng) => {
      const form = new FormData();
      form.append('file', new Blob([content], { type: 'image/png' }), name);
      return form;
    };
    const imageUpload = (paper, form = imageForm()) =>
      call('papers/[id]/question-images', 'POST', form, { id: paper.id });
    const imageGet = (url) => {
      const fileId = url.split('/')[3];
      return load('app/api/files/[...slug]/route.ts').GET(new Request('http://localhost' + url), {
        params: { slug: [fileId, 'question.png'] },
      });
    };
    const newQuestion = (paper, text = 'Inserted question') => ({
      id: crypto.randomUUID(),
      question_text: text,
      option_a: '(1)',
      option_b: '(2)',
      option_c: '(3)',
      option_d: '(4)',
      option_e: '(5)',
      correct_option: 'b',
      image_url: null,
    });
    await t.test(
      'existing attempt snapshots retain original questions without storing or exposing answer keys',
      async () => {
        const [attempt] =
          await sql`SELECT * FROM exam_attempts WHERE exam_id=${legacy[0].id} AND student_id=${alice.id}`;
        assert.equal(attempt.question_snapshot.length, 2);
        assert.equal('correct_option' in attempt.question_snapshot[0], false);
        identity = alice;
        const own = await session(term, legacy[0]);
        assert.equal(own.status, 200);
        assert.equal('question_snapshot' in own.body.attempt, false);
        assert.equal(own.body.questions.length, 2);
        assert.equal(own.body.attempt.score, 1);
      }
    );
    await t.test(
      'replace images, insert in the middle, remove and reorder without changing submitted or active question sets',
      async () => {
        let detail = await editablePaper('Editable existing attempts');
        const firstImage = await imageUpload(detail.paper);
        assert.equal(firstImage.status, 200);
        let saved = await saveSet(
          detail.paper,
          detail.questions.map((q, i) =>
            i === 0 ? { ...q, image_url: firstImage.body.image_url } : q
          )
        );
        assert.equal(saved.status, 200);
        detail = saved.body;
        identity = alice;
        const begun = await session(groupA, detail.paper, 'POST');
        assert.equal(begun.status, 200);
        assert.equal(JSON.stringify(begun.body).includes('correct_option'), false);
        assert.equal('question_snapshot' in begun.body.attempt, false);
        await session(groupA, detail.paper, 'PUT', {
          answers: detail.questions.map((q, i) => ({
            question_id: q.id,
            selected_option: i === 1 ? 'b' : 'a',
          })),
        });
        const completed = await submit(groupA, detail.paper);
        assert.equal(completed.body.attempt.score, 2);
        identity = bob;
        assert.equal((await session(groupA, detail.paper, 'POST')).status, 200);
        const before =
          await sql`SELECT id,student_id,score,total_points,question_snapshot FROM exam_attempts WHERE exam_id=${detail.paper.id} ORDER BY id`;
        identity = teacher;
        const replacement = await imageUpload(detail.paper);
        assert.equal(replacement.status, 200);
        assert.equal((await imageGet(replacement.body.image_url)).status, 200);
        const inserted = newQuestion(detail.paper),
          original = detail.questions;
        saved = await saveSet(detail.paper, [
          original[2],
          inserted,
          {
            ...original[0],
            question_text: 'Revised wording',
            image_url: replacement.body.image_url,
          },
        ]);
        assert.equal(saved.status, 200);
        assert.equal(saved.body.questions.length, 3);
        assert.deepEqual(
          saved.body.questions.map((q) => q.id),
          [original[2].id, inserted.id, original[0].id]
        );
        assert.equal(
          (await sql`SELECT is_archived FROM questions WHERE id=${original[1].id}`)[0].is_archived,
          true
        );
        assert.deepEqual(
          await sql`SELECT id,student_id,score,total_points,question_snapshot FROM exam_attempts WHERE exam_id=${detail.paper.id} ORDER BY id`,
          before
        );
        identity = alice;
        const review = await session(groupA, detail.paper);
        assert.deepEqual(
          review.body.questions.map((q) => q.id),
          original.map((q) => q.id)
        );
        assert.equal(review.body.questions[0].image_url, firstImage.body.image_url);
        assert.equal(review.body.questions[0].question_text, 'Question 1');
        assert.equal((await imageGet(firstImage.body.image_url)).status, 200);
        assert.equal((await imageGet(replacement.body.image_url)).status, 403);
        identity = bob;
        assert.equal(
          (
            await session(groupA, detail.paper, 'PUT', {
              answers: [{ question_id: inserted.id, selected_option: 'b' }],
            })
          ).status,
          400
        );
        assert.equal(
          (
            await session(groupA, detail.paper, 'PUT', {
              answers: original.map((q) => ({ question_id: q.id, selected_option: 'a' })),
            })
          ).status,
          200
        );
        const bobResult = await submit(groupA, detail.paper);
        assert.equal(bobResult.body.attempt.score, 3);
        assert.equal(bobResult.body.attempt.total_points, 3);
        const charlie = await account('new-question-set-student');
        identity = teacher;
        await groupChange(charlie, [groupA.id]);
        identity = charlie;
        const next = await session(groupA, saved.body.paper, 'POST');
        assert.equal(next.status, 200);
        assert.deepEqual(
          next.body.questions.map((q) => q.id),
          saved.body.questions.map((q) => q.id)
        );
        assert.equal((await imageGet(replacement.body.image_url)).status, 200);
        assert.equal((await imageGet(firstImage.body.image_url)).status, 403);
        await session(groupA, saved.body.paper, 'PUT', {
          answers: saved.body.questions.map((q) => ({
            question_id: q.id,
            selected_option: q.correct_option,
          })),
        });
        assert.equal((await submit(groupA, saved.body.paper)).body.attempt.score, 3);
        identity = teacher;
        const correction = await call(
          'papers/[id]/questions',
          'PUT',
          { questions: [{ id: original[0].id, correct_option: 'b' }] },
          { id: detail.paper.id }
        );
        assert.equal(correction.status, 200);
        const grades =
          await sql`SELECT student_id,score,total_points,question_snapshot FROM exam_attempts WHERE exam_id=${detail.paper.id}`;
        assert.equal(grades.find((a) => a.student_id === alice.id).score, 1);
        assert.equal(grades.find((a) => a.student_id === bob.id).score, 2);
        assert.equal(grades.find((a) => a.student_id === charlie.id).score, 2);
        assert.ok(grades.every((a) => a.total_points === 3));
        assert.deepEqual(
          grades.find((a) => a.student_id === alice.id).question_snapshot,
          before.find((a) => a.student_id === alice.id).question_snapshot
        );
        assert.equal(
          (
            await sql`SELECT is_correct FROM student_answers WHERE attempt_id=${begun.body.attempt.id} AND question_id=${original[0].id}`
          )[0].is_correct,
          false
        );
        const teacherReview = await call('papers/[id]/attempts/[attemptId]', 'GET', undefined, {
          id: detail.paper.id,
          attemptId: begun.body.attempt.id,
        });
        assert.deepEqual(
          teacherReview.body.answers.map((q) => q.question_id),
          original.map((q) => q.id)
        );
        assert.equal(teacherReview.body.answers[0].correct_option, 'b');
        assert.equal(teacherReview.body.answers[0].image_url, firstImage.body.image_url);
        assert.equal(
          (
            await call(
              'papers/[id]/questions',
              'PUT',
              { questions: [{ id: inserted.id, correct_option: 'c' }] },
              { id: detail.paper.id }
            )
          ).status,
          200
        );
        const after =
          await sql`SELECT student_id,score FROM exam_attempts WHERE exam_id=${detail.paper.id}`;
        assert.equal(after.find((a) => a.student_id === alice.id).score, 1);
        assert.equal(after.find((a) => a.student_id === bob.id).score, 2);
        assert.equal(after.find((a) => a.student_id === charlie.id).score, 1);
      }
    );
    await t.test(
      'changing question counts keeps the marking scale consistent for old and new attempts',
      async () => {
        let detail = await editablePaper('Keep marking scale');
        identity = alice;
        await session(groupA, detail.paper, 'POST');
        await session(groupA, detail.paper, 'PUT', {
          answers: detail.questions.map((q) => ({ question_id: q.id, selected_option: 'a' })),
        });
        assert.equal((await submit(groupA, detail.paper)).body.attempt.score, 3);
        identity = teacher;
        const saved = await saveSet(detail.paper, detail.questions.slice(0, 2));
        assert.equal(saved.status, 200);
        assert.equal(saved.body.paper.part1_max, 3);
        assert.equal(saved.body.paper.question_maximum, 2);
        identity = bob;
        const started = await session(groupA, saved.body.paper, 'POST');
        assert.equal(started.body.questions.length, 2);
        await session(groupA, saved.body.paper, 'PUT', {
          answers: saved.body.questions.map((q) => ({ question_id: q.id, selected_option: 'a' })),
        });
        const result = await submit(groupA, saved.body.paper);
        assert.equal(result.body.attempt.score, 2);
        assert.equal(result.body.attempt.total_points, 2);
        const point = (await progress(groupA)).body.points.find((p) => p.id === detail.paper.id);
        assert.equal(point.part1_score, 3);
        assert.equal(point.part1_average, 3);
        assert.equal(point.combined_maximum, 3);
        identity = teacher;
        const roster = (await call('papers/[id]/marks', 'GET', undefined, { id: detail.paper.id }))
          .body.marks;
        assert.equal(roster.find((m) => m.student_id === bob.id).automatic_part1_score, 3);
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...saved.body.paper, group_ids: [groupA.id], is_published: true },
              { id: detail.paper.id }
            )
          ).status,
          200
        );
        await call(
          'papers/[id]/marks',
          'PUT',
          { student_id: alice.id, part1_score: 0 },
          { id: detail.paper.id }
        );
        assert.equal(
          (
            await call(
              'papers/[id]/questions',
              'PUT',
              { questions: [{ id: detail.questions[0].id, correct_option: 'b' }] },
              { id: detail.paper.id }
            )
          ).status,
          200
        );
        const marked = (
          await call('papers/[id]/marks', 'GET', undefined, { id: detail.paper.id })
        ).body.marks.find((m) => m.student_id === alice.id);
        assert.equal(marked.part1_score, 0);
        assert.equal(marked.automatic_part1_score, 2);
      }
    );
    await t.test(
      'question edits detect stale revisions, reject foreign images and support removing all questions as a draft',
      async () => {
        let detail = await editablePaper('Question editing validation');
        const first = await saveSet(detail.paper, [...detail.questions, newQuestion(detail.paper)]);
        assert.equal(first.status, 200);
        assert.equal(first.body.paper.part1_max, 4);
        assert.equal((await saveSet(detail.paper, detail.questions)).status, 409);
        const foreign = await editablePaper('Different paper image');
        const image = await imageUpload(foreign.paper);
        assert.equal(image.status, 200);
        assert.equal(
          (
            await saveSet(
              first.body.paper,
              first.body.questions.map((q, i) =>
                i === 0 ? { ...q, image_url: image.body.image_url } : q
              )
            )
          ).status,
          403
        );
        assert.equal(
          (await saveSet(first.body.paper, [first.body.questions[0], first.body.questions[0]]))
            .status,
          400
        );
        assert.equal(
          (
            await saveSet(
              first.body.paper,
              first.body.questions.map((q, i) =>
                i === 0 ? { ...q, image_url: 'https://example.com/a.png' } : q
              )
            )
          ).status,
          400
        );
        const emptied = await saveSet(first.body.paper, []);
        assert.equal(emptied.status, 200);
        assert.equal(emptied.body.paper.is_published, false);
        assert.equal(emptied.body.paper.question_count, 0);
        assert.equal(
          (
            await sql`SELECT count(*)::int AS count FROM questions WHERE exam_id=${detail.paper.id}`
          )[0].count,
          4
        );
        assert.equal(
          (
            await call(
              'papers/[id]',
              'PATCH',
              { ...emptied.body.paper, group_ids: [groupA.id], is_published: true },
              { id: detail.paper.id }
            )
          ).status,
          400
        );
        const restored = await saveSet(emptied.body.paper, [newQuestion(detail.paper)]);
        assert.equal(restored.status, 200);
        assert.equal(restored.body.paper.question_count, 1);
        identity = alice;
        assert.equal((await saveSet(restored.body.paper, restored.body.questions)).status, 403);
      }
    );
    await t.test(
      'question image staging is private and validates image contents, size and teacher ownership',
      async () => {
        const detail = await editablePaper('Private staged images');
        const uploaded = await imageUpload(detail.paper);
        assert.equal(uploaded.status, 200);
        assert.equal((await imageGet(uploaded.body.image_url)).status, 200);
        identity = alice;
        assert.equal((await imageGet(uploaded.body.image_url)).status, 403);
        assert.equal((await imageUpload(detail.paper)).status, 403);
        identity = otherTeacher;
        assert.equal((await imageGet(uploaded.body.image_url)).status, 403);
        assert.equal((await imageUpload(detail.paper)).status, 404);
        identity = null;
        assert.equal((await imageGet(uploaded.body.image_url)).status, 401);
        identity = teacher;
        assert.equal(
          (await imageUpload(detail.paper, imageForm('bad.png', Buffer.from('not an image'))))
            .status,
          400
        );
        assert.equal(
          (
            await imageUpload(
              detail.paper,
              imageForm('huge.png', Buffer.alloc(5 * 1024 * 1024 + 1))
            )
          ).status,
          400
        );
        const saved = await saveSet(
          detail.paper,
          detail.questions.map((q, i) =>
            i === 0 ? { ...q, image_url: uploaded.body.image_url } : q
          )
        );
        assert.equal(saved.status, 200);
        assert.equal(
          (
            await saveSet(
              saved.body.paper,
              saved.body.questions.map((q, i) => (i === 0 ? { ...q, image_url: null } : q))
            )
          ).status,
          200
        );
      }
    );
    await t.test(
      'Part II question PDFs can be replaced while preserving submissions and their original question PDF',
      async () => {
        identity = teacher;
        const paper = (
          await call(
            'papers',
            'POST',
            payload('physical', [groupA.id], {
              title: 'Replace Part II PDF',
              part1_max: 0,
              part2_max: 100,
              part2_delivery_mode: 'online',
            })
          )
        ).body.paper;
        const pdf = (name) => {
          const form = new FormData();
          form.append(
            'file',
            new Blob(['%PDF-1.4\n' + name], { type: 'application/pdf' }),
            name + '.pdf'
          );
          return form;
        };
        const upload = () =>
          call(
            'workspaces/[id]/papers/[paperId]/part2',
            'POST',
            (() => {
              const form = pdf('answers');
              form.append('question_pdf_url', first.body.pdf_url);
              return form;
            })(),
            context(groupA, paper)
          );
        const first = await call(
          'papers/[id]/file',
          'POST',
          pdf('original'),
          { id: paper.id },
          '?part=2'
        );
        assert.equal(first.status, 200);
        identity = alice;
        const answer = await upload();
        assert.equal(answer.status, 200);
        assert.equal(answer.body.submission.question_pdf_url, first.body.pdf_url);
        identity = teacher;
        const second = await call(
          'papers/[id]/file',
          'POST',
          pdf('replacement'),
          { id: paper.id },
          '?part=2'
        );
        assert.equal(second.status, 200);
        assert.notEqual(first.body.pdf_url, second.body.pdf_url);
        assert.equal((await imageGet(first.body.pdf_url)).status, 200);
        assert.equal((await imageGet(second.body.pdf_url)).status, 200);
        await sql`UPDATE papers SET part2_start_time=now()-interval '2 hours',part2_end_time=now()-interval '1 hour' WHERE id=${paper.id}`;
        identity = alice;
        assert.equal((await imageGet(first.body.pdf_url)).status, 200);
        assert.equal((await imageGet(second.body.pdf_url)).status, 403);
        const own = await call(
          'workspaces/[id]/papers/[paperId]/part2',
          'GET',
          undefined,
          context(groupA, paper)
        );
        assert.equal(own.body.paper.part2_pdf_url, first.body.pdf_url);
        assert.equal(own.body.submissions.length, 1);
        identity = bob;
        assert.equal((await imageGet(first.body.pdf_url)).status, 403);
        assert.equal((await imageGet(second.body.pdf_url)).status, 403);
        identity = otherTeacher;
        assert.equal((await imageGet(first.body.pdf_url)).status, 403);
      }
    );
  } finally {
    await database.close();
  }
});

test('dashboard schedules use school dates and actual attempt deadlines without changing saved data', () => {
  const { buildStudentDashboard } = load('lib/student-dashboard.ts');
  const classes = [
    { id: 'class-a', name: 'Term Papers' },
    { id: 'class-b', name: 'Paper Class' },
  ];
  const now = new Date('2026-12-29T20:00:00Z'); // Already 30 December in Sri Lanka.
  const paper = (id, extra = {}) => ({
    id,
    title: id,
    delivery_mode: 'online',
    paper_date: '2026-12-30',
    part1_max: 50,
    part2_max: 0,
    duration_minutes: 60,
    start_time: null,
    end_time: null,
    created_at: '2026-12-01T00:00:00Z',
    classes: [classes[0]],
    attempt_id: null,
    attempt_started_at: null,
    submitted_at: null,
    part1_score: null,
    part2_score: null,
    ...extra,
  });
  const inputs = [
    paper('available'),
    paper('future', { start_time: '2026-12-31T01:00:00Z' }),
    paper('closed', { end_time: '2026-12-29T19:00:00Z' }),
    paper('resume', {
      attempt_id: 'attempt-1',
      attempt_started_at: '2026-12-29T19:30:00Z',
      end_time: '2026-12-29T20:15:00Z',
    }),
    paper('expired', { attempt_id: 'attempt-2', attempt_started_at: '2026-12-29T18:00:00Z' }),
    paper('physical-today', { delivery_mode: 'physical' }),
    paper('physical-yesterday', { delivery_mode: 'physical', paper_date: '2026-12-29' }),
    paper('partial-zero', {
      delivery_mode: 'physical',
      paper_date: '2026-12-28',
      part2_max: 50,
      part1_score: 0,
    }),
    paper('submitted', { submitted_at: '2026-12-29T19:00:00Z', part1_score: 40, classes }),
  ];
  const before = JSON.stringify(inputs),
    dashboard = buildStudentDashboard(classes, [...inputs, inputs[8]], now);
  assert.equal(dashboard.exams.length, 5);
  assert.equal(dashboard.exams[0].id, 'resume');
  assert.equal(dashboard.exams[0].event_at, '2026-12-29T20:15:00.000Z');
  assert.equal(dashboard.exams.find((exam) => exam.id === 'expired').status, 'timed_out');
  assert.equal(
    dashboard.exams.some((exam) => exam.id === 'closed' || exam.id === 'physical-yesterday'),
    false
  );
  assert.equal(
    dashboard.exams.find((exam) => exam.id === 'future').href,
    '/student/groups/class-a?view=exams'
  );
  assert.equal(
    dashboard.exams.find((exam) => exam.id === 'physical-today').delivery_mode,
    'physical'
  );
  assert.equal(dashboard.stats.upcoming_count, 2);
  assert.equal(dashboard.stats.available_count, 1);
  assert.equal(dashboard.stats.in_progress_count, 1);
  assert.equal(dashboard.stats.completed_count, 1);
  assert.equal(dashboard.stats.average_percentage, 40);
  assert.equal(dashboard.stats.result_count, 2);
  assert.equal(dashboard.stats.awaiting_marks, 2);
  const partial = dashboard.progress.find((result) => result.id === 'partial-zero');
  assert.equal(partial.score, 0);
  assert.equal(partial.maximum, 50);
  assert.equal(partial.complete, false);
  assert.equal(JSON.stringify(inputs), before);
  const independent = buildStudentDashboard(
    classes,
    [
      paper('mixed', {
        delivery_mode: 'physical',
        paper_date: '2026-12-28',
        part2_max: 50,
        part2_delivery_mode: 'online',
        start_time: '2026-12-28T01:00:00Z',
        end_time: '2026-12-28T03:00:00Z',
        part2_start_time: '2026-12-29T19:00:00Z',
        part2_end_time: '2026-12-29T21:00:00Z',
      }),
    ],
    now
  );
  assert.equal(independent.exams.length, 1);
  assert.equal(independent.exams[0].part, 2);
  assert.equal(independent.exams[0].status, 'available');
  assert.match(independent.exams[0].href, /\/part2$/);
  const standalone = buildStudentDashboard(
    classes,
    [
      paper('part2-upload', {
        part1_max: 0,
        part2_max: 100,
        part2_delivery_mode: 'online',
        part2_start_time: '2026-12-29T19:00:00Z',
        part2_end_time: '2026-12-29T21:00:00Z',
      }),
      paper('part2-physical', { part1_max: 0, part2_max: 100, part2_delivery_mode: 'physical' }),
      paper('part2-marked-zero', {
        part1_max: 0,
        part2_max: 100,
        part2_delivery_mode: 'physical',
        part2_score: 0,
      }),
      paper('part2-submitted', {
        part1_max: 0,
        part2_max: 100,
        part2_delivery_mode: 'online',
        part2_submitted_at: '2026-12-29T19:00:00Z',
      }),
    ],
    now
  );
  assert.equal(standalone.exams.length, 2);
  assert.ok(standalone.exams.every((exam) => exam.part === 2));
  assert.equal(standalone.stats.completed_count, 2);
  assert.equal(standalone.stats.awaiting_marks, 1);
  assert.equal(standalone.stats.available_count, 1);
  assert.equal(standalone.stats.upcoming_count, 1);
  assert.equal(standalone.progress[0].score, 0);
  assert.equal(standalone.progress[0].maximum, 100);
  assert.equal(standalone.progress[0].complete, true);
  const { hasOnlinePart, hasPhysicalPart, partAvailability, paperDeliveryLabel } =
    load('lib/paper-parts.ts');
  const onlyPhysical = {
    part1_max: 0,
    part2_max: 100,
    delivery_mode: 'online',
    part2_delivery_mode: 'physical',
    start_time: null,
    end_time: null,
  };
  assert.equal(hasOnlinePart(onlyPhysical), false);
  assert.equal(hasPhysicalPart(onlyPhysical), true);
  assert.equal(paperDeliveryLabel(onlyPhysical), 'Physical');
  assert.equal(partAvailability(onlyPhysical, 1, now.getTime()), 'not_included');
});
