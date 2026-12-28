/* Explicit Testnet integration exercise for the exact browser adapter. */
"use strict";
if(process.argv[2]!=="--publish-testnet")throw Error("Supply --publish-testnet to use only disposable Testnet accounts.");
const assert=require("node:assert/strict"),fs=require("node:fs");
global.self=global;
global.window=global;
const sdk = require("../site/vendor/stellar-sdk.min.js");
const create=require("../site/testnet.js");
require("../site/data/wasm.js");
const api=create(sdk,require("../site/data/proof.json").wasm);
const guestKey=sdk.Keypair.random();
const funds={title:"Open Library",budgetUSD:4900,version:3,scope:"Index 60 public-domain books."};
const steps=[];
async function main(){
 const a=await api.start(funds,[3,5,5],guestKey.publicKey(),console.log,NS_WASM);
 assert.equal(a.signers[1],null);
 const g={signers:[null,guestKey],bundle:a.bundle};
 const apply=async(s,rank,fn,code=null,changed=false)=>{
   const current=await api.inspect(a.bundle);
   const result=await api.decide(s,0,rank,fn,current.states[0].rev,changed);
   steps.push(result);console.log(result);
   assert.equal(result.code,code);
   return await api.inspect(a.bundle);
 };
 await assert.rejects(api.decide(a,0,1,"approve",0),/reviewer tab/);
 await apply(a,0,"approve");
 assert.equal((await apply(g,1,"approve")).states[0].votes,3);
 assert.equal((await apply(a,0,"leave")).states[0].votes,2);
 await apply(a,3,"accept");
 await apply(a,-1,"record",12);
 const approved=await apply(a,3,"approve");
 while((await api.inspect(a.bundle)).ledger<approved.states[0].ready)await new Promise(r=>setTimeout(r,3600));
 await apply(a,-1,"record",10,true);
 const done=await apply(a,-1,"record");
 assert.equal(done.awards[0].motion,api.digest(a.bundle.packets[0]));
 assert.equal(done.awards[0].votes,3);
 await apply(a,-1,"record",15);
 console.log("Browser adapter round passed");
 if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify({bundle:a.bundle,setup:a.setup,steps,final:done},null,2),{flag:'wx'});
}
main().catch(e=>{console.error(e.message,e.cause?.code,e.stack?.split("\n").slice(1,4));process.exitCode=1});
