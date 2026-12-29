import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const database = new PGlite();
const modules = new Map();
let identity = null;
function sql(strings, ...values) {
  const query = typeof strings === 'string' ? strings : strings.reduce((text, part, index) => text + (index ? `$${index}` : '') + part, '');
  const params = typeof strings === 'string' ? values[0] || [] : values;
  const execute = async client => (await client.query(query, params)).rows;
  return { execute, then: (resolve, reject) => execute(database).then(resolve, reject) };
}
sql.transaction = queries => database.transaction(async client => {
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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const localRequire = name => {
    if (name === '@/lib/db') return { sql };
    if (name === '@/lib/auth-server') return { getAuthUser: async () => identity };
    if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}
async function call(route, method = 'GET', body, params = {}, search = '') {
  const response = await load(`app/api/${route}/route.ts`)[method](new Request(`http://localhost/api/${route}${search}`, {
    method, ...(body === undefined ? {} : body instanceof FormData ? { body } : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  }), { params });
  return { status: response.status, body: await response.json() };
}
async function account(name, role = 'student', label = false) {
  return (await sql`INSERT INTO users (email,password_hash,full_name,role,is_student) VALUES (${`${name}@test.local`},'test-hash',${name},${role},${label}) RETURNING *`)[0];
}
const groupChange = (student, ids) => call('students/[id]', 'PATCH', { group_ids: ids }, { id: student.id });
const read = (table, filters = [], select = '*') => call('data', 'POST', { table, action: 'select', select, filters });
const eq = (column, value) => ({ column, operator: 'eq', value });

test('rebuilt group paper workspaces preserve and isolate online and physical results',async t=>{
 try{
  for(const file of fs.readdirSync(path.join(root,'migrations')).filter(name=>name.endsWith('.sql')&&name<'013_').sort())await database.exec(fs.readFileSync(path.join(root,'migrations',file),'utf8'));
  const teacher=await account('teacher','teacher'),otherTeacher=await account('other','teacher');
  const alice=await account('alice'),bob=await account('bob'),outsider=await account('outsider');
  const groupNames=['2027 Theory Clz papers','2027 Paper Clz Papers','2027 Term Papers','2027 Special Papers'];
  const groups={};
  for(const name of groupNames){const [group]=await sql`INSERT INTO student_groups (teacher_id,name) VALUES (${teacher.id},${name}) RETURNING *`;groups[name]=group;}
  const theory=groups[groupNames[0]],paperClass=groups[groupNames[1]],term=groups[groupNames[2]],special=groups[groupNames[3]];
  await sql`INSERT INTO student_group_members (group_id,student_id) VALUES (${theory.id},${alice.id}),(${theory.id},${bob.id})`;
  const legacy=[];
  for(const title of ['Chemistry Paper 01','Chemistry Paper 03','Paper Class Day 02','Christmas Special Paper']){
   const [exam]=await sql`INSERT INTO exams (teacher_id,title,is_published) VALUES (${teacher.id},${title},true) RETURNING *`;
   await sql`INSERT INTO exam_groups VALUES (${exam.id},${theory.id},${teacher.id})`;
   await sql`INSERT INTO questions (exam_id,question_text,option_a,option_b,option_c,option_d,option_e,correct_option,order_index) VALUES
    (${exam.id},'First question','1','2','3','4','5','a',0),(${exam.id},'Second question','1','2','3','4','5','b',1)`;
   const [attempt]=await sql`INSERT INTO exam_attempts (exam_id,student_id,score,total_points,is_graded,submitted_at) VALUES (${exam.id},${alice.id},1,2,true,now()) RETURNING *`;
   const [q]=await sql`SELECT id FROM questions WHERE exam_id=${exam.id} ORDER BY order_index LIMIT 1`;
   await sql`INSERT INTO student_answers (attempt_id,question_id,selected_option,is_correct) VALUES (${attempt.id},${q.id},'a',true)`;
   legacy.push(exam);
  }
  const [physical]=await sql`INSERT INTO progress_papers (teacher_id,title,paper_date,part1_max,part2_max) VALUES (${teacher.id},'Season 1 Paper 1','2026-12-18',50,50) RETURNING *`;
  await sql`INSERT INTO paper_marks (paper_id,student_id,part1_score) VALUES (${physical.id},${alice.id},20),(${physical.id},${bob.id},0)`;
  const counts={};for(const table of ['users','questions','exam_attempts','student_answers','paper_marks'])counts[table]=(await sql(`SELECT count(*)::int AS count FROM ${table}`))[0].count;
  for(const name of ['013_unified_group_papers.sql','014_restore_paper_group_catalogue.sql'])await database.transaction(tx=>tx.exec(fs.readFileSync(path.join(root,'migrations',name),'utf8')));
  const context=(group,paper)=>({id:group.id,paperId:paper.id});
  const session=(group,paper,method='GET',body)=>call('workspaces/[id]/papers/[paperId]/attempt',method,body,context(group,paper));
  const submit=(group,paper,body)=>call('workspaces/[id]/papers/[paperId]/submit','POST',body,context(group,paper));
  const progress=(group,student)=>call('workspaces/[id]/progress','GET',undefined,{id:group.id},student?`?student_id=${student.id}`:'');
  const payload=(mode,ids,extra={})=>({title:'New '+mode,delivery_mode:mode,paper_date:'2026-12-29',part1_max:50,part2_max:mode==='online'?0:100,group_ids:ids,duration_minutes:120,question_count:2,is_published:true,...extra});
  await t.test('migration keeps original primary keys and restores named papers into the intended groups',async()=>{
   for(const [table,count]of Object.entries(counts))assert.equal((await sql(`SELECT count(*)::int AS count FROM ${table}`))[0].count,count);
   identity=teacher;assert.equal((await call('papers')).body.papers.length,5);
   const mapping=await sql`SELECT p.id,p.delivery_mode,g.name FROM papers p JOIN paper_groups pg ON pg.paper_id=p.id JOIN student_groups g ON g.id=pg.group_id`;
   assert.equal(mapping.find(row=>row.id===physical.id).delivery_mode,'physical');
   assert.equal(mapping.find(row=>row.id===physical.id).name,paperClass.name);
   assert.equal(mapping.find(row=>row.id===legacy[0].id).name,term.name);
   assert.equal(mapping.find(row=>row.id===legacy[1].id).name,term.name);
   assert.equal(mapping.find(row=>row.id===legacy[2].id).name,paperClass.name);
   assert.equal(mapping.find(row=>row.id===legacy[3].id).name,special.name);
   assert.equal((await sql`SELECT count(*)::int AS count FROM student_group_members WHERE group_id=${term.id}`)[0].count,2);
  });
  await t.test('each student workspace contains only papers assigned to that group',async()=>{
   identity=alice;
   assert.equal((await call('workspaces/[id]','GET',undefined,{id:term.id})).body.papers.length,2);
   assert.equal((await call('workspaces/[id]','GET',undefined,{id:paperClass.id})).body.papers.length,2);
   assert.equal((await call('workspaces/[id]','GET',undefined,{id:special.id})).body.papers.length,1);
   assert.equal((await call('workspaces/[id]','GET',undefined,{id:theory.id})).body.papers.length,0);
   assert.equal((await call('groups')).body.groups.length,4);
   identity=outsider;assert.equal((await call('workspaces/[id]','GET',undefined,{id:term.id})).status,404);
  });
  await t.test('physical Part I marks and zero values populate Overall without inventing Part II',async()=>{
   identity=alice;const result=await progress(paperClass);assert.equal(result.status,200);
   const point=result.body.points.find(point=>point.id===physical.id);
   assert.equal(point.part1_score,20);assert.equal(point.part2_score,null);
   assert.equal(point.part1_average,10);assert.equal(point.part1_count,2);assert.equal(point.part2_count,0);
   assert.equal(point.combined_score,20);assert.equal(point.combined_maximum,50);assert.equal(point.combined_average,10);
   const {getProgressValues}=load('lib/progress.ts');assert.equal(getProgressValues(point,'combined').score,20);
   const top=await call('workspaces/[id]/top-performers','GET',undefined,{id:paperClass.id},`?paper_id=${physical.id}&part=overall`);
   assert.equal(top.body.performers.length,2);assert.equal(top.body.performers[1].score,0);
   identity=bob;assert.equal((await progress(paperClass)).body.points.find(point=>point.id===physical.id).combined_score,0);
  });
  await t.test('student dashboard isolates memberships and own scores, and counts a shared paper once',async()=>{
   await sql`INSERT INTO paper_groups (paper_id,group_id,teacher_id) VALUES (${legacy[0].id},${special.id},${teacher.id})`;
   const [hidden]=await sql`INSERT INTO papers (teacher_id,title,is_published) VALUES (${teacher.id},'Hidden dashboard paper',false) RETURNING *`;
   await sql`INSERT INTO paper_groups (paper_id,group_id,teacher_id) VALUES (${hidden.id},${term.id},${teacher.id})`;
   try{
    identity=alice;
    const response=await call('student/dashboard','GET',undefined,{},`?student_id=${bob.id}`);
    assert.equal(response.status,200);const dashboard=response.body;
    assert.equal(dashboard.stats.class_count,4);assert.equal(dashboard.stats.result_count,5);
    assert.equal(dashboard.stats.completed_count,4);assert.equal(dashboard.stats.average_percentage,48);
    assert.equal(dashboard.stats.best_percentage,50);
    const shared=dashboard.progress.filter(result=>result.id===legacy[0].id);
    assert.equal(shared.length,1);assert.equal(shared[0].classes.length,2);
    const partial=dashboard.progress.find(result=>result.id===physical.id);
    assert.equal(partial.score,20);assert.equal(partial.maximum,50);assert.equal(partial.complete,false);
    assert.equal(JSON.stringify(dashboard).includes(hidden.title),false);
    assert.equal(JSON.stringify(dashboard).includes('correct_option'),false);
    assert.equal(JSON.stringify(dashboard).includes('password_hash'),false);
    identity=bob;const own=await call('student/dashboard');
    assert.equal(own.body.stats.result_count,1);assert.equal(own.body.stats.average_percentage,0);
    identity=outsider;const empty=await call('student/dashboard');
    assert.equal(empty.status,200);assert.equal(empty.body.stats.class_count,0);
    assert.equal(empty.body.stats.average_percentage,null);assert.deepEqual(empty.body.exams,[]);
    assert.deepEqual(empty.body.progress,[]);
    identity=teacher;assert.equal((await call('student/dashboard')).status,403);
    identity=null;assert.equal((await call('student/dashboard')).status,401);
   }finally{
    await sql`DELETE FROM paper_groups WHERE paper_id=${legacy[0].id} AND group_id=${special.id}`;
    await sql`DELETE FROM papers WHERE id=${hidden.id}`;
   }
  });
  await t.test('all existing online results appear in the same progress and rankings as physical marks',async()=>{
   identity=alice;const result=await progress(term);assert.equal(result.body.points.length,2);
   assert.equal(result.body.points[0].part1_score,1);assert.equal(result.body.points[0].combined_maximum,2);
   const point=(await progress(paperClass)).body.points.find(point=>point.id===legacy[2].id);
   assert.equal(point.combined_score,1);assert.equal(point.part2_count,0);
   assert.equal((await session(term,legacy[0])).body.questions[0].correct_option,'a');
  });
  await t.test('physical exams cannot be started online and generic exam APIs cannot expose keys',async()=>{
   identity=alice;assert.equal((await session(paperClass,physical,'POST')).status,400);
   assert.equal((await read('questions',[eq('exam_id',legacy[0].id)])).status,410);
   assert.equal((await call('progress')).status,410);
   const own=await read('users');assert.equal(own.body.data.length,1);assert.equal('password_hash'in own.body.data[0],false);
  });
  let groupA,groupB,sharedPhysical,newOnline;
  await t.test('teachers create physical and online papers with several group assignments',async()=>{
   identity=teacher;
   groupA=(await call('groups','POST',{name:'Small class A'})).body.group;
   groupB=(await call('groups','POST',{name:'Small class B'})).body.group;
   await groupChange(alice,[term.id,paperClass.id,special.id,theory.id,groupA.id,groupB.id]);
   await groupChange(bob,[term.id,paperClass.id,special.id,theory.id,groupA.id]);
   await groupChange(outsider,[groupB.id]);
   sharedPhysical=(await call('papers','POST',payload('physical',[groupA.id,groupB.id],{title:'Shared physical',part2_max:0}))).body.paper;
   const created=await call('papers','POST',payload('online',[groupA.id,groupB.id],{title:'Shared online'}));
   assert.equal(created.status,200);newOnline=created.body.paper;assert.equal(newOnline.is_published,false);
   assert.equal((await sql`SELECT count(*)::int AS count FROM paper_groups WHERE paper_id=${newOnline.id}`)[0].count,2);
   identity=alice;assert.equal((await session(groupA,newOnline)).status,404);
  });
  await t.test('group comparisons and rankings are isolated, even for the same shared paper',async()=>{
   identity=teacher;
   for(const [student,score]of [[alice,10],[bob,20],[outsider,40]])assert.equal((await call('papers/[id]/marks','PUT',{student_id:student.id,part1_score:score,part2_score:null},{id:sharedPhysical.id})).status,200);
   identity=alice;
   const a=(await progress(groupA)).body.points.find(point=>point.id===sharedPhysical.id),b=(await progress(groupB)).body.points.find(point=>point.id===sharedPhysical.id);
   assert.equal(a.part1_average,15);assert.equal(a.part1_highest,20);assert.equal(a.part1_count,2);
   assert.equal(b.part1_average,25);assert.equal(b.part1_highest,40);assert.equal(b.part1_count,2);
   identity=bob;assert.equal((await progress(groupB)).status,404);
   assert.equal((await call('workspaces/[id]/top-performers','GET',undefined,{id:groupA.id},`?paper_id=${legacy[0].id}&part=part1`)).status,404);
  });
  let onlineQuestions;
  await t.test('online drafts require a complete key before publishing, with teacher ownership enforced',async()=>{
   identity=teacher;
   const detail=await call('papers/[id]','GET',undefined,{id:newOnline.id});onlineQuestions=detail.body.questions;
   const config={...newOnline,group_ids:[groupA.id,groupB.id],is_published:true};
   assert.equal((await call('papers/[id]','PATCH',config,{id:newOnline.id})).status,400);
   onlineQuestions=onlineQuestions.map((q,index)=>({...q,correct_option:index?'c':'b'}));
   assert.equal((await call('papers/[id]/questions','PUT',{questions:onlineQuestions},{id:newOnline.id})).status,200);
   assert.equal((await call('papers/[id]','PATCH',config,{id:newOnline.id})).status,200);
   newOnline={...newOnline,is_published:true};
   identity=otherTeacher;assert.equal((await call('papers/[id]','GET',undefined,{id:newOnline.id})).status,404);
   assert.equal((await call('papers/[id]','PATCH',config,{id:newOnline.id})).status,404);
  });
  await t.test('online starts are resumable across assigned groups and never disclose the key before submission',async()=>{
   identity=alice;const preview=await session(groupA,newOnline);assert.equal(preview.body.questions.length,0);
   const begun=await session(groupA,newOnline,'POST');assert.equal(begun.status,200);assert.equal(begun.body.questions.length,2);
   assert.equal(JSON.stringify(begun.body).includes('correct_option'),false);
   assert.equal((await session(groupB,newOnline,'POST')).body.attempt.id,begun.body.attempt.id);
   assert.equal((await sql`SELECT count(*)::int AS count FROM exam_attempts WHERE exam_id=${newOnline.id} AND student_id=${alice.id}`)[0].count,1);
   const saved=await session(groupA,newOnline,'PUT',{answers:[{question_id:onlineQuestions[0].id,selected_option:'b'},{question_id:onlineQuestions[1].id,selected_option:'a'}],score:999});
   assert.equal(saved.status,200);
   const foreign=(await sql`SELECT id FROM questions WHERE exam_id=${legacy[0].id} LIMIT 1`)[0];
   assert.equal((await session(groupA,newOnline,'PUT',{answers:[{question_id:foreign.id,selected_option:'a'}]})).status,400);
  });
  await t.test('submission grades on the server, is idempotent, and makes submitted results available for review',async()=>{
   identity=alice;const result=await submit(groupA,newOnline,{score:999,total_points:999,is_graded:true});
   assert.equal(result.status,200);assert.equal(result.body.attempt.score,1);assert.equal(result.body.attempt.total_points,2);
   assert.equal(result.body.questions[0].correct_option,'b');
   assert.equal((await submit(groupB,newOnline)).body.attempt.submitted_at,result.body.attempt.submitted_at);
   assert.equal((await session(groupA,newOnline,'PUT',{answers:[{question_id:onlineQuestions[1].id,selected_option:'c'}]})).status,409);
   const point=(await progress(groupA)).body.points.find(point=>point.id===newOnline.id);assert.equal(point.combined_score,1);
  });
  await t.test('manual Part II results combine with automatic online Part I without overwriting it',async()=>{
   identity=teacher;const config={...newOnline,part2_max:10,group_ids:[groupA.id,groupB.id]};
   assert.equal((await call('papers/[id]','PATCH',config,{id:newOnline.id})).status,200);
   assert.equal((await call('papers/[id]/marks','PUT',{student_id:alice.id,part1_score:2,part2_score:5},{id:newOnline.id})).status,200);
   identity=alice;const point=(await progress(groupA)).body.points.find(point=>point.id===newOnline.id);
   assert.equal(point.part1_score,1);assert.equal(point.part2_score,5);assert.equal(point.combined_score,6);assert.equal(point.combined_maximum,12);
   identity=teacher;assert.equal((await call('papers/[id]','DELETE',undefined,{id:newOnline.id})).status,409);
  });
  await t.test('physical marks validate ranges, retain zero, and clearing marks never deletes student accounts',async()=>{
   identity=teacher;
   assert.equal((await call('papers/[id]/marks','PUT',{student_id:alice.id,part1_score:51,part2_score:0},{id:physical.id})).status,400);
   assert.equal((await call('papers/[id]/marks','PUT',{student_id:bob.id,part1_score:0,part2_score:30},{id:physical.id})).status,200);
   identity=bob;const point=(await progress(paperClass)).body.points.find(point=>point.id===physical.id);assert.equal(point.combined_score,30);assert.equal(point.combined_maximum,100);
   identity=teacher;assert.equal((await call('papers/[id]/marks','PUT',{student_id:bob.id,part1_score:null,part2_score:null},{id:physical.id})).status,200);
   assert.equal((await sql`SELECT count(*)::int AS count FROM users WHERE id=${bob.id}`)[0].count,1);
  });
  await t.test('mark entry identifies same-name accounts by email without exposing the roster to students',async()=>{
   identity=teacher;const result=await call('papers/[id]/marks','GET',undefined,{id:physical.id});
   assert.equal(result.status,200);assert.equal(result.body.marks.find(mark=>mark.student_id===alice.id).email,alice.email);
   identity=alice;assert.equal((await call('papers/[id]/marks','GET',undefined,{id:physical.id})).status,403);
  });
  await t.test('scheduled exams and expired timers are enforced on the server',async()=>{
   identity=teacher;
   let timed=(await call('papers','POST',payload('online',[groupA.id],{title:'Timed',duration_minutes:1}))).body.paper;
   const detail=(await call('papers/[id]','GET',undefined,{id:timed.id})).body;
   const keyed=detail.questions.map(q=>({...q,correct_option:'a'}));await call('papers/[id]/questions','PUT',{questions:keyed},{id:timed.id});
   const future=new Date(Date.now()+600000).toISOString();
   await call('papers/[id]','PATCH',{...timed,start_time:future,group_ids:[groupA.id],is_published:true},{id:timed.id});
   identity=bob;assert.equal((await session(groupA,timed,'POST')).status,409);
   identity=teacher;await call('papers/[id]','PATCH',{...timed,start_time:null,group_ids:[groupA.id],is_published:true},{id:timed.id});
   identity=bob;assert.equal((await session(groupA,timed,'POST')).status,200);
   await session(groupA,timed,'PUT',{answers:[{question_id:keyed[0].id,selected_option:'a'}]});
   await sql`UPDATE exam_attempts SET started_at=now()-interval '2 minutes' WHERE exam_id=${timed.id} AND student_id=${bob.id}`;
   const expired=await session(groupA,timed);assert.equal(expired.status,200);assert.ok(expired.body.attempt.submitted_at);assert.equal(expired.body.attempt.score,1);
  });
  await t.test('editing the answer key recalculates online scores without changing physical marks',async()=>{
   identity=teacher;onlineQuestions=onlineQuestions.map((q,index)=>({...q,correct_option:index?'c':'a'}));
   assert.equal((await call('papers/[id]/questions','PUT',{questions:onlineQuestions},{id:newOnline.id})).status,200);
   identity=alice;const point=(await progress(groupA)).body.points.find(point=>point.id===newOnline.id);
   assert.equal(point.part1_score,0);assert.equal(point.part2_score,5);assert.equal(point.combined_score,5);
  });
  await t.test('PDF access is protected for physical papers and invalid files are rejected',async()=>{
   identity=teacher;
   const invalid=new FormData();invalid.append('file',new Blob(['not a PDF'],{type:'application/pdf'}),'bad.pdf');
   assert.equal((await call('papers/[id]/file','POST',invalid,{id:physical.id})).status,400);
   const form=new FormData();form.append('file',new Blob(['%PDF-1.4\n'],{type:'application/pdf'}),'physical.pdf');
   const uploaded=await call('papers/[id]/file','POST',form,{id:physical.id});assert.equal(uploaded.status,200);
   const fileId=uploaded.body.pdf_url.split('/')[3],getFile=load('app/api/files/[...slug]/route.ts').GET;
   const request=(id=fileId)=>getFile(new Request('http://localhost/api/files/'+id+'/physical.pdf'),{params:{slug:[id,'physical.pdf']}});
   identity=null;assert.equal((await request()).status,401);identity=outsider;assert.equal((await request(fileId.toUpperCase())).status,403);
   identity=alice;const response=await request();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
  });
  await t.test('removing a membership revokes the group workspace and retains attempts and answers',async()=>{
   identity=teacher;await groupChange(outsider,[]);identity=outsider;
   assert.equal((await session(groupB,newOnline)).status,404);
   assert.equal((await call('workspaces/[id]','GET',undefined,{id:groupB.id})).status,404);
   assert.equal((await sql`SELECT count(*)::int AS count FROM exam_attempts WHERE exam_id=${newOnline.id} AND student_id=${alice.id}`)[0].count,1);
  });
 }finally{await database.close();}
});

test('dashboard schedules use school dates and actual attempt deadlines without changing saved data',()=>{
 const {buildStudentDashboard}=load('lib/student-dashboard.ts');
 const classes=[{id:'class-a',name:'Term Papers'},{id:'class-b',name:'Paper Class'}];
 const now=new Date('2026-12-29T20:00:00Z'); // Already 30 December in Sri Lanka.
 const paper=(id,extra={})=>({id,title:id,delivery_mode:'online',paper_date:'2026-12-30',part1_max:50,part2_max:0,
  duration_minutes:60,start_time:null,end_time:null,created_at:'2026-12-01T00:00:00Z',classes:[classes[0]],
  attempt_id:null,attempt_started_at:null,submitted_at:null,part1_score:null,part2_score:null,...extra});
 const inputs=[
  paper('available'),
  paper('future',{start_time:'2026-12-31T01:00:00Z'}),
  paper('closed',{end_time:'2026-12-29T19:00:00Z'}),
  paper('resume',{attempt_id:'attempt-1',attempt_started_at:'2026-12-29T19:30:00Z',end_time:'2026-12-29T20:15:00Z'}),
  paper('expired',{attempt_id:'attempt-2',attempt_started_at:'2026-12-29T18:00:00Z'}),
  paper('physical-today',{delivery_mode:'physical'}),
  paper('physical-yesterday',{delivery_mode:'physical',paper_date:'2026-12-29'}),
  paper('partial-zero',{delivery_mode:'physical',paper_date:'2026-12-28',part2_max:50,part1_score:0}),
  paper('submitted',{submitted_at:'2026-12-29T19:00:00Z',part1_score:40,classes}),
 ];
 const before=JSON.stringify(inputs),dashboard=buildStudentDashboard(classes,[...inputs,inputs[8]],now);
 assert.equal(dashboard.exams.length,5);
 assert.equal(dashboard.exams[0].id,'resume');assert.equal(dashboard.exams[0].event_at,'2026-12-29T20:15:00.000Z');
 assert.equal(dashboard.exams.find(exam=>exam.id==='expired').status,'timed_out');
 assert.equal(dashboard.exams.some(exam=>exam.id==='closed'||exam.id==='physical-yesterday'),false);
 assert.equal(dashboard.exams.find(exam=>exam.id==='future').href,'/student/groups/class-a?view=exams');
 assert.equal(dashboard.exams.find(exam=>exam.id==='physical-today').delivery_mode,'physical');
 assert.equal(dashboard.stats.upcoming_count,2);assert.equal(dashboard.stats.available_count,1);
 assert.equal(dashboard.stats.in_progress_count,1);assert.equal(dashboard.stats.completed_count,1);
 assert.equal(dashboard.stats.average_percentage,40);assert.equal(dashboard.stats.result_count,2);
 assert.equal(dashboard.stats.awaiting_marks,2);
 const partial=dashboard.progress.find(result=>result.id==='partial-zero');
 assert.equal(partial.score,0);assert.equal(partial.maximum,50);assert.equal(partial.complete,false);
 assert.equal(JSON.stringify(inputs),before);
});

