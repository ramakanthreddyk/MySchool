import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summariseResults} from '../frontend/analysis-results.js';

/** Verify mixed test maxima aggregate as percentages rather than raw marks. */
test('analysis normalizes marks and averages GPA across mixed maxima',()=>{
 const summary=summariseResults([
  {max:20,result:{mark:'15',absent:false,grade_label:'B',grade_points:3}},
  {max:100,result:{mark:'75',absent:false,grade_label:'B',grade_points:3}},
  {max:50,result:{mark:null,absent:true,grade_label:null,grade_points:null}}
 ]);
 assert.equal(summary.entered,3);
 assert.equal(summary.scored,2);
 assert.equal(summary.absent,1);
 assert.equal(summary.average,'75.0%');
 assert.equal(summary.gpa,'3.00');
 assert.equal(summary.pass,'100%');
});

/** Verify an all-absent group has no invented average or GPA. */
test('analysis does not invent averages for absent-only results',()=>{
 const summary=summariseResults([{max:20,result:{mark:null,absent:true,grade_label:null,grade_points:null}}]);
 assert.equal(summary.average,'—');
 assert.equal(summary.gpa,'—');
 assert.equal(summary.pass,'—');
});
