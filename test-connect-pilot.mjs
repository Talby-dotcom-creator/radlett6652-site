import {stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const code=stripTypeScriptTypes(readFileSync('src/lib/checkConnect.ts','utf8'))
const {checkConnect}=await import('data:text/javascript,'+encodeURIComponent(code))
const good={user_id:'pilot',access_role:'administrator',enabled:true}
for (const [label,expected,identity,row,result] of [
 ['approved','pilot','pilot',good,'allowed'],
 ['signed out',undefined,undefined,null,'denied'],
 ['missing identity','pilot',undefined,good,'denied'],
 ['switched account','pilot','other',good,'denied'],
 ['unassigned','other','other',null,'denied'],
 ['wrong owner','other','other',good,'denied'],
 ['disabled','pilot','pilot',{...good,enabled:false},'denied'],
 ['unrecognised role','pilot','pilot',{...good,access_role:'other'},'denied'],
 ['member','pilot','pilot',{...good,access_role:'member'},'denied'],
 ['secretary','pilot','pilot',{...good,access_role:'secretary'},'denied'],
 ['treasurer','pilot','pilot',{...good,access_role:'treasurer'},'denied'],
 ['failed lookup','pilot','pilot','error','unavailable']
]){
 const status=await checkConnect(expected,{identity:async()=>identity,assignment:async()=>{if(row==='error')throw Error();return row}})
 assert.equal(status,result,label);console.log('PASS',label)
}

