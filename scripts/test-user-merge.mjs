import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(root, 'migrations/011_merge_profiles_into_users.sql'),
  'utf8'
);
async function oldSchema(database) {
  for (const name of fs
    .readdirSync(path.join(root, 'migrations'))
    .filter((name) => name.endsWith('.sql') && name < '011_')
    .sort()) {
    await database.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
  }
}

test('merge existing users and profiles without losing accounts or relationships', async (t) => {
  const database = new PGlite();
  const query = async (text, values = []) => (await database.query(text, values)).rows;
  try {
    await oldSchema(database);
    // Match installations which already have extra, unsynchronised user fields.
    await database.exec(
      "ALTER TABLE users ADD COLUMN school text NOT NULL DEFAULT ''; ALTER TABLE users ADD COLUMN is_student boolean NOT NULL DEFAULT false;"
    );
    const [teacher] = await query(
      "INSERT INTO users (email,password_hash,full_name,role,created_at,updated_at) VALUES ('teacher@test.local','teacher-hash','Teacher','teacher','2020-01-01','2020-02-01') RETURNING *"
    );
    const [student] = await query(
      "INSERT INTO users (email,password_hash,full_name,role,school,is_student,created_at,updated_at) VALUES ('student@test.local','student-hash','Student','student','Outdated school',true,'2021-01-01','2021-02-01') RETURNING *"
    );
    const [accountOnly] = await query(
      "INSERT INTO users (email,password_hash,full_name,role,school,is_student) VALUES ('account-only@test.local','standalone-hash','Standalone','student','Standalone school',true) RETURNING *"
    );
    await query(
      "INSERT INTO profiles (id,full_name,role,school,is_student) VALUES ($1,'Teacher','teacher','Teacher school',false)",
      [teacher.id]
    );
    await query(
      "INSERT INTO profiles (id,full_name,role,phone,school,is_student,avatar_url) VALUES ($1,'Student','student','0771234567','Current school',false,'/api/files/photo-id/avatar.png')",
      [student.id]
    );
    const [beforeStudent] = await query('SELECT * FROM users WHERE id=$1', [student.id]);
    const [exam] = await query(
      "INSERT INTO exams (teacher_id,title) VALUES ($1,'Existing exam') RETURNING id",
      [teacher.id]
    );
    const [question] = await query(
      "INSERT INTO questions (exam_id,option_a,option_b,option_c,option_d,correct_option) VALUES ($1,'A','B','C','D','a') RETURNING id",
      [exam.id]
    );
    const [attempt] = await query(
      'INSERT INTO exam_attempts (exam_id,student_id) VALUES ($1,$2) RETURNING id',
      [exam.id, student.id]
    );
    await query(
      "INSERT INTO student_answers (attempt_id,question_id,selected_option) VALUES ($1,$2,'a')",
      [attempt.id, question.id]
    );
    const [paper] = await query(
      "INSERT INTO progress_papers (teacher_id,title,paper_date,part1_max,part2_max) VALUES ($1,'Existing paper','2026-01-01',50,100) RETURNING id",
      [teacher.id]
    );
    await query(
      'INSERT INTO paper_marks (paper_id,student_id,part1_score,part2_score) VALUES ($1,$2,0,75.5)',
      [paper.id, student.id]
    );
    await database.exec(
      'CREATE TABLE merge_fk_probe (id integer PRIMARY KEY, owner_id uuid REFERENCES profiles(id) ON UPDATE CASCADE ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED)'
    );
    await query('INSERT INTO merge_fk_probe VALUES (1,$1)', [student.id]);
    await database.transaction((tx) => tx.exec(migration));

    await t.test(
      'one physical account table preserves credentials and authoritative profile fields',
      async () => {
        const relations = await query(
          "SELECT relname,relkind FROM pg_class WHERE oid IN ('public.users'::regclass,'public.profiles'::regclass) ORDER BY relname"
        );
        assert.deepEqual(relations, [
          { relname: 'profiles', relkind: 'v' },
          { relname: 'users', relkind: 'r' },
        ]);
        assert.equal((await query('SELECT count(*)::int AS count FROM users'))[0].count, 3);
        const [merged] = await query('SELECT * FROM users WHERE id=$1', [student.id]);
        for (const key of ['id', 'email', 'password_hash', 'created_at', 'updated_at']) {
          assert.deepEqual(merged[key], beforeStudent[key], key);
        }
        assert.equal(merged.school, 'Current school');
        assert.equal(merged.is_student, false);
        assert.equal(merged.avatar_url, '/api/files/photo-id/avatar.png');
        assert.equal(merged.phone, '0771234567');
        const [standalone] = await query('SELECT * FROM users WHERE id=$1', [accountOnly.id]);
        assert.equal(standalone.school, 'Standalone school');
        assert.equal(standalone.is_student, true);
        assert.equal(standalone.password_hash, 'standalone-hash');
        const [mark] = await query('SELECT * FROM paper_marks WHERE student_id=$1', [student.id]);
        assert.equal(Number(mark.part1_score), 0);
        assert.equal(Number(mark.part2_score), 75.5);
      }
    );
    await t.test(
      'all referencing keys point to users and retain their original actions',
      async () => {
        const dependencies = await query(
          "SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype='f' AND confrelid='public.users'::regclass"
        );
        assert.equal(dependencies.length, 5);
        const probe = dependencies.find((row) => row.conname === 'merge_fk_probe_owner_id_fkey');
        assert.match(
          probe.definition,
          /ON UPDATE CASCADE ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED/
        );
        const sync = await query(
          "SELECT tgname FROM pg_trigger WHERE tgname IN ('trigger_sync_user_to_profile','trigger_sync_profile_to_user')"
        );
        assert.equal(sync.length, 0);
      }
    );
    await t.test(
      'reapplying migration preserves profile values and account timestamps',
      async () => {
        const before = await query('SELECT * FROM users ORDER BY id');
        await database.transaction((tx) => tx.exec(migration));
        assert.deepEqual(await query('SELECT * FROM users ORDER BY id'), before);
      }
    );
    await t.test('legacy signup and profile updates use the same account row', async () => {
      const [account] = await query(
        "INSERT INTO users (email,password_hash,full_name,role) VALUES ('legacy@test.local','legacy-hash','Legacy','student') RETURNING id"
      );
      const [profile] = await query(
        "INSERT INTO profiles (id,full_name,role,school,is_student) VALUES ($1,'Legacy','student','Legacy school',true) RETURNING *",
        [account.id]
      );
      assert.equal(profile.school, 'Legacy school');
      assert.equal('password_hash' in profile, false);
      assert.equal('email' in profile, false);
      assert.equal(
        (await query('SELECT count(*)::int AS count FROM users WHERE id=$1', [account.id]))[0]
          .count,
        1
      );
      await query(
        "UPDATE profiles SET school='Updated legacy school', is_student=false WHERE id=$1",
        [account.id]
      );
      const [stored] = await query(
        'SELECT school,is_student,password_hash FROM users WHERE id=$1',
        [account.id]
      );
      assert.deepEqual(stored, {
        school: 'Updated legacy school',
        is_student: false,
        password_hash: 'legacy-hash',
      });
      await assert.rejects(
        query(
          "INSERT INTO profiles (id,full_name,role) VALUES (gen_random_uuid(),'Orphan','student')"
        ),
        /account must exist/
      );
    });
    await t.test('deleting a student still cascades to attempts, answers and marks', async () => {
      await query('DELETE FROM users WHERE id=$1', [student.id]);
      for (const table of ['exam_attempts', 'student_answers', 'paper_marks']) {
        assert.equal((await query(`SELECT count(*)::int AS count FROM ${table}`))[0].count, 0);
      }
      assert.equal((await query('SELECT owner_id FROM merge_fk_probe'))[0].owner_id, null);
      assert.equal((await query('SELECT count(*)::int AS count FROM exams'))[0].count, 1);
      assert.equal((await query('SELECT count(*)::int AS count FROM progress_papers'))[0].count, 1);
      await query('DELETE FROM users WHERE id=$1', [teacher.id]);
      for (const table of ['exams', 'questions', 'progress_papers']) {
        assert.equal((await query(`SELECT count(*)::int AS count FROM ${table}`))[0].count, 0);
      }
    });
  } finally {
    await database.close();
  }
});

test('unexpected dependencies roll back the entire migration', async () => {
  const database = new PGlite();
  try {
    await oldSchema(database);
    await database.exec('CREATE VIEW other_profile_dependency AS SELECT id FROM profiles');
    await assert.rejects(
      database.transaction((tx) => tx.exec(migration)),
      /depend/
    );
    const {
      rows: [relation],
    } = await database.query("SELECT relkind FROM pg_class WHERE oid='public.profiles'::regclass");
    assert.equal(relation.relkind, 'r');
    const { rows: columns } = await database.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='avatar_url'"
    );
    assert.equal(columns.length, 0);
    const { rows: triggers } = await database.query(
      "SELECT tgname FROM pg_trigger WHERE tgname='trigger_sync_user_to_profile'"
    );
    assert.equal(triggers.length, 1);
  } finally {
    await database.close();
  }
});
