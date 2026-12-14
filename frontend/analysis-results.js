import {GRADE_POINTS} from '../shared/grade-points.js';
const standardGrades=new Set(Object.keys(GRADE_POINTS));

/** Format a ratio as a whole percentage, or a dash for an empty denominator. */
function percentage(part,whole){return whole?Math.round(part/whole*100)+'%':'—';}

/** Aggregate marked percentages, standard letter grades and absences independently. */
export function summariseResults(entries){
 const marked=entries.filter(entry=>!entry.result.absent&&entry.result.mark!=null);
 const graded=entries.filter(entry=>standardGrades.has(entry.result.grade_label));
 const average=marked.length?marked.reduce((total,entry)=>total+(Number(entry.result.mark)/entry.max)*100,0)/marked.length:null;
 const points=graded.map(entry=>Number(entry.result.grade_points)).filter(Number.isFinite);
 const gpa=points.length?points.reduce((total,value)=>total+value,0)/points.length:null;
 return{
  entered:entries.length,
  scored:marked.length,
  absent:entries.filter(entry=>entry.result.absent).length,
  average:average==null?'—':average.toFixed(1)+'%',
  pass:percentage(graded.filter(entry=>GRADE_POINTS[entry.result.grade_label]>0).length,graded.length),
  gpa:gpa==null?'—':gpa.toFixed(2)
 };
}
