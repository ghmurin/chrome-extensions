const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function probe(redirect) {
  const context = vm.createContext({URLSearchParams, allowed: url =>
    ['www.douyin.com','media.douyinvod.com'].includes(new URL(url).hostname)});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../douyin-boost/probe.js'),'utf8'),context);
  context.probeRangeHead = async url => ({ok:true,url:redirect || url,size_bytes:1000});
  context.mp4Metadata = async () => ({width:3840,height:2160});
  return context.probeAweme({uri:'test-id'});
}

test('Unknown redirect keeps the exact verified original endpoint',async()=>{
  const {original}=await probe('https://rotating.example.test/signed.mp4');
  assert.equal(original.track.urls.length,1);
  const url=new URL(original.track.urls[0]);
  assert.equal(url.origin+url.pathname,'https://www.douyin.com/aweme/v1/play/');
  assert.equal(url.searchParams.get('video_id'),'test-id');
  assert.equal(url.searchParams.get('improve_bitrate'),'1');
});

test('Supported CDN is preferred and original endpoint is retained once',async()=>{
  const cdn='https://media.douyinvod.com/clip.mp4';
  const {original}=await probe(cdn);
  assert.equal(original.track.urls[0],cdn);
  assert.equal(original.track.urls.length,2);
  assert.equal((await probe()).original.track.urls.length,1);
});
