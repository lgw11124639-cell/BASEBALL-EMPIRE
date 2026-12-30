const assert=require('node:assert/strict'),vm=require('node:vm'),c=require('./helpers/game-context.cjs')(),run=s=>vm.runInContext(s,c);
run(`state=world(0);var html='',node={remove(){}};document.querySelector=()=>node;document.body={insertAdjacentHTML(where,value){html=value}};`);
for(const kind of ['highSchool','college','independent'])for(const [value,expected] of [[5+1/3,'5.1'],[5+2/3,'5.2'],[7.99999999999999,'8.0'],[0,'0.0']]){
 run(`var p={id:991,name:'표기 확인',position:'P',age:20,games:3,innings:${value},strikeouts:9,teamId:0,schoolId:0};var league={players:[p],prospects:[p],teams:[{id:0,name:'시험 팀'}],schools:[{id:0,name:'시험 학교'}]};state.highSchoolBaseball={[state.year]:league};state.collegeBaseball={[state.year]:league};state.independentBaseball={[state.year]:league};showAmateurPlayer(${JSON.stringify(kind)},991);`);
 const html=run('html');assert.match(html,new RegExp('투구 이닝</span><strong>'+expected.replace('.','\\.')+'</strong>'));assert.match(html,new RegExp('<td>'+expected.replace('.','\\.')+'</td>'));assert.doesNotMatch(html,/\d+\.\d{4,}/);
}
const postseason=run(`postseasonStatsPanel({games:[{playerStats:[{playerId:1,name:'투수',teamId:0,stats:{inningsPitched:5+2/3,pitchingStrikeouts:7}}]}]})`);
assert.match(postseason,/>5\.2<\/td>/);assert.doesNotMatch(postseason,/>5\.7<\/td>/);
console.log('PASS amateur current/history and postseason innings use outs-based baseball notation without long floating-point decimals');
