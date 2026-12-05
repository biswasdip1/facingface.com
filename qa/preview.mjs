/** NON-PRODUCTION preview harness. Production remains npm run build && npm start.
 * This file never imports the backend, reads credentials, or connects to a database.
 * All /api requests terminate here. Sample mutations are memory-only; unsupported
 * operations fail explicitly. Do not deploy this server or use it for real accounts.
 */
import express from 'express';
import { createServer } from 'vite';
import superjson from 'superjson';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.use(express.json({limit:'1mb'}));
app.use('/__preview__/assets', express.static(path.join(root,'qa/assets')));
const photo='/__preview__/assets/phewa-lake-jean-marie-hullot.jpg';
const date=new Date('2026-12-02T12:00:00Z');
const baseUser={emailVerified:true,role:'user',avatar:null,coverPhoto:photo,coverCropY:50,createdAt:new Date('2025-03-18'),updatedAt:date,lastSignedIn:date,lastSeenAt:date,lastCallsSeenAt:date,suspendedUntil:null,isVerified:false,hometown:'Pokhara, Nepal',currentLocation:'Kathmandu, Nepal',currentRole:'Community storyteller',website:null,youtubeChannel:null,hobby:'Photography & weekend walks',birthDay:12,birthMonth:4,phone:null,phoneVerified:false};
const users={101:{...baseUser,id:101,name:'Aarav Sharma',email:'aarav@example.invalid',openId:'preview-101',bio:'Collecting little moments, mountain stories and good conversations. Based in Kathmandu.'},102:{...baseUser,id:102,name:'Maya Gurung',email:'maya@example.invalid',openId:'preview-102',bio:'Outside whenever possible. Sharing the places and people that make Nepal feel like home.'},103:{...baseUser,id:103,name:'Suman Rai',email:'suman@example.invalid',openId:'preview-103',coverPhoto:null,bio:'Making room for more creativity in everyday life.'}};
const post=(id,authorId,text,extra={})=>({id,authorId,text,mediaUrl:null,mediaType:null,photo2Url:null,photo3Url:null,photo1Caption:null,photo2Caption:null,photo3Caption:null,photo1Alt:null,photo2Alt:null,photo3Alt:null,linkUrl:null,linkTitle:null,linkDescription:null,linkImage:null,linkSiteName:null,pageId:null,audience:'public',taggedPeople:null,feeling:null,checkInLocation:null,docUrl:null,docName:null,docSize:null,docType:null,bgColor:null,audioUrl:null,audioName:null,audioDuration:null,resharedFromId:null,reshareComment:null,isPinned:false,videoViews:0,editedAt:null,hideEditHistory:false,createdAt:date,updatedAt:date,...extra});
let posts=[post(201,102,'Some places make you slow down. An early morning by Phewa Lake, with the mountains keeping us company.\n\nWhere do you go when you need a little quiet?',{mediaUrl:photo,mediaType:'image',photo1Alt:'Phewa Lake and the Annapurna mountain range in Pokhara, Nepal',photo1Caption:'Sample photograph: Jean-Marie Hullot · CC BY 2.0',checkInLocation:'Phewa Lake, Pokhara'}),post(202,103,'A small reminder for today: you don’t have to travel far to find something worth sharing. A kind conversation, a new idea, a walk around the neighbourhood.\n\nWhat has made your week a little brighter?'),post(203,101,'Hello, FacingFace. Here’s to more real conversations and the little moments that connect us.\n\nI’m planning a community photo walk this weekend. Anyone interested?',{isPinned:true})];
let comments=[{id:301,postId:201,authorId:103,parentId:null,text:'That view never gets old. Thank you for sharing a little calm with us.',createdAt:date,updatedAt:date}];
const reactions=new Map(),saved=new Set(); let following=true; const unknown=new Set();
// Additional invented media fixtures: all local, with no live uploads or accounts.
// The silent one-second MP4 derives from the existing Jean-Marie Hullot lake photo (CC BY 2.0); links are in the preview label below.
const storyAuthors={...users,104:{id:104,name:'Nima Sherpa',avatar:null},105:{id:105,name:'Prakash Thapa',avatar:null},106:{id:106,name:'Lhamo Tamang',avatar:null}};
const sampleStories=[102,103,104,105,106].map((authorId,index)=>({id:601+index,authorId,mediaUrl:index%2?'/__preview__/assets/story-preview-sample.mp4':photo,mediaType:index%2?'video':'photo',caption:'Local sample story only',duration:5000,viewCount:0,expiresAt:new Date(Date.now()+86400000),createdAt:date}));
const storyViewed=new Set();
const countsFor=(id)=>({counts:{like:18,love:9,...(reactions.has(id)?{[reactions.get(id)]:10}:{})},total:27+(reactions.has(id)?1:0),myReaction:reactions.get(id)??null,reactors:[{userId:103,name:'Suman Rai',avatar:null,reaction:'love'}]});
const feed=(items)=>({posts:items,authors:users,likeCounts:Object.fromEntries(items.map(p=>[p.id,27])),commentCounts:{201:comments.length},resharedPosts:{},resharedAuthors:{}});
function resolve(name,input={},guest=false,method='GET'){
 const i=input??{};
 if(name==='auth.me')return guest?null:users[101];
 if(name==='auth.logout')return {success:true};
 if(name==='posts.feed')return feed(i.offset?[]:posts);
 if(name==='users.updateProfile'){
  if(guest||method!=='POST'||Object.keys(i).length!==1||!Number.isInteger(i.coverCropY)||i.coverCropY<0||i.coverCropY>100)throw new Error('Preview only: only the sample member cover position can be changed.');
  users[101].coverCropY=i.coverCropY;return {success:true};
 }
 if(name==='posts.getByUser')return posts.filter(p=>p.authorId===i.userId);
 if(name==='users.getProfile')return {user:users[i.userId]??null,followerCount:248,followingCount:136,postCount:posts.filter(p=>p.authorId===i.userId).length};
 if(name==='users.profileViewerSummary')return {totalCount:12,recentViewers:[{id:102,userId:102,name:'Maya Gurung',avatar:null,viewedAt:date}]};
 if(name==='users.recordProfileView')return {success:true};
 if(name==='follows.status')return {following};
 if(name==='follows.toggle'){following=!following;return {following};}
 if(name==='friends.status')return {status:'none'};
 if(name==='friends.pendingCount')return {count:2};
 if(name==='blocks.check')return {iBlocked:false,blockedMe:false};
 if(name==='postReactions.getCounts')return countsFor(i.postId);
 if(name==='postReactions.set'){if(i.reaction)reactions.set(i.postId,i.reaction);else reactions.delete(i.postId);return {success:true};}
 if(name==='reactions.getCounts')return {counts:{},myReactions:[]};
 if(name==='bookmarks.isBookmarked')return {bookmarked:saved.has(i.postId)};
 if(name==='bookmarks.toggle'){saved.has(i.postId)?saved.delete(i.postId):saved.add(i.postId);return {bookmarked:saved.has(i.postId)};}
 if(name==='bookmarks.getCounts'||name==='shares.getCounts'||name==='posts.getReshareCount')return Object.fromEntries((i.postIds??[]).map(id=>[id,0]));
 if(name==='bookmarks.getSaved')return feed(posts.filter(p=>saved.has(p.id)));
 if(name==='comments.list')return {comments:comments.filter(c=>c.postId===i.postId),authors:users,likeCounts:{},likedIds:[]};
 if(name==='comments.create'){const c={...i,id:400+comments.length,authorId:101,parentId:i.parentId??null,createdAt:new Date(),updatedAt:new Date()};comments.push(c);return c;}
 if(name==='posts.getById'){const p=posts.find(p=>p.id===i.postId);return p?{post:p,author:users[p.authorId],likeCount:27,commentCount:1,resharedPost:null,resharedAuthor:null}:null;}
 if(name==='posts.getLikedPostIds')return [];
 if(name==='polls.getForPost')return {poll:null};
 if(name==='stories.feed')return {stories:sampleStories,authors:storyAuthors,viewedIds:[...storyViewed]};
 if(name==='stories.hasActive')return {hasActive:sampleStories.some(s=>s.authorId===i.userId)};
 if(name==='stories.view'){storyViewed.add(i.storyId);return {success:true};}
 if(name==='stories.getReactionCounts')return {};
 if(name==='landing.preview')return {posts:posts.map(p=>({id:p.id,excerpt:p.text,createdAt:p.createdAt.toISOString(),author:{name:users[p.authorId].name,avatar:null,isVerified:false},image:p.mediaUrl?{url:photo,kind:'photo'}:null}))};
 if(name==='events.getMy')return {events:[]};
 if(name==='events.birthdays')return {today:[],upcoming:[]};
 if(name==='recommendations.feed')return {...feed(posts.slice().reverse()),reasons:Object.fromEntries(posts.map(p=>[p.id,'recent_activity']))};
 if(name==='recommendations.settings')return {interests:[],learnFromActivity:false};
 if(name==='notifications.unreadCount')return {count:3};
 if(name==='dm.unreadCount')return {count:2};
 if(name==='callHistory.missedCount')return {count:1};
 if(name==='websiteNotice.getActive')return null;
 if(name==='push.getVapidPublicKey')return null;
 if(name==='auth.checkEmailVerified')return {verified:true};
 if(name==='users.search'||name==='search.users')return Object.values(users).filter(u=>u.name.toLowerCase().includes((i.query??i.search??'').toLowerCase()));
 // Invented headlines for typography QA, never fetched from a real news source.
 if(name==='newsFeed.headlines')return [
  {title:'A little more room for community conversations',link:'https://example.invalid/sample-news/community',sourceName:'Sample community news',language:'en',publishedAt:date.toISOString(),imageUrl:photo},
  {title:'स्थानीय समुदायमा नयाँ विचार र अनुभव बाँड्ने अवसर',link:'https://example.invalid/sample-news/nepali',sourceName:'नमुना नेपाली समाचार',language:'ne',publishedAt:date.toISOString(),imageUrl:null},
  {title:'Weekend walks bring neighbours together',link:'https://example.invalid/sample-news/walks',sourceName:'Sample local stories',language:'en',publishedAt:date.toISOString(),imageUrl:'/__preview__/assets/missing-news-thumbnail.jpg'}
 ];
 if(name==='feedNews.list')return [];
 if(method==='POST')throw new Error('Preview only: this action is disabled. No live data has been changed.');
 if(!unknown.has(name)){unknown.add(name);console.log('Fixture empty response:',name);}
 return [];
}
app.get('/__preview__/member',(_req,res)=>{res.setHeader('Set-Cookie','ff_preview_guest=; Path=/; Max-Age=0; SameSite=Lax');res.redirect('/');});
app.get('/__preview__/visitor',(_req,res)=>{res.setHeader('Set-Cookie','ff_preview_guest=1; Path=/; SameSite=Lax');res.redirect('/');});
app.get('/__preview__/status',(_req,res)=>res.json({sampleOnly:true,liveBackendConnected:false,unsupportedQueries:[...unknown]}));
app.all('/api/trpc/:paths',async(req,res)=>{
 const paths=req.params.paths.split(',');const batched=req.query.batch==='1';
 const raw=req.method==='GET'?JSON.parse(String(req.query.input??'{}')):req.body??{};
 const guest=(req.headers.cookie??'').includes('ff_preview_guest=1');
 const results=paths.map((name,n)=>{try{const val=batched?raw[n]:raw;const input=val?superjson.deserialize(val):undefined;return {result:{data:superjson.serialize(resolve(name,input,guest,req.method))}};}catch(error){return {error:{json:{message:String(error.message),code:-32003,data:{code:'FORBIDDEN',httpStatus:403,path:name}}}};}});
 if(paths.includes('auth.logout'))res.setHeader('Set-Cookie','ff_preview_guest=1; Path=/; SameSite=Lax');
 res.json(batched?results:results[0]);
});
app.use('/api',(_req,res)=>res.status(403).json({error:'Preview only. Live API and uploads are disabled.'}));
app.use('/socket.io',(_req,res)=>res.status(404).end());
const label='<aside id="sample-preview-label" style="position:fixed;bottom:88px;left:10px;z-index:2147483647;padding:7px 10px;max-width:285px;border-radius:9px;background:#173d37;color:#fff;font:11px/1.5 system-ui;box-shadow:0 2px 12px #0002">Preview only · sample content · no live account<br><a style="color:#d7f4e7" href="/__preview__/member">Sample member</a> · <a style="color:#d7f4e7" href="/__preview__/visitor">Visitor view</a><br><a style="color:#d7f4e7" href="https://commons.wikimedia.org/wiki/File:Phewa_Lake_in_Pokhara_%2815715573565%29.jpg" target="_blank" rel="noopener noreferrer">Photo: Jean-Marie Hullot</a> · <a style="color:#d7f4e7" href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener noreferrer">CC BY 2.0</a></aside>';
const vite=await createServer({configFile:path.join(root,'vite.config.ts'),server:{middlewareMode:true},plugins:[{name:'sample-preview-label',transformIndexHtml:html=>html.replace('</body>',label+'</body>')}]});
app.use(vite.middlewares);
const port=Number(process.env.PORT??3000);
app.listen(port,'0.0.0.0',()=>console.log(`Sample-only FacingFace preview listening on ${port}. Live backend is NOT connected.`));
