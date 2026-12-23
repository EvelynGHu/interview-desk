// Shared by the desktop folder sync and the static phone editor. No network or persistence.
(() => {
  'use strict';
  const encoder = new TextEncoder();
  const maxBytes = 16 * 1024 * 1024;
  const bytes = value => Uint8Array.from(atob(value), c=>c.charCodeAt(0));
  function base64(data) {
    let out = '';
    for (let i=0;i<data.length;i+=8192) out+=String.fromCharCode(...data.subarray(i,i+8192));
    return btoa(out);
  }
  function check(password) {
    if (!window.crypto?.subtle) throw Error('请从采访台桌面版或可信的 HTTPS 手机页面打开。');
    if (typeof password!=='string'||password.trim().length<12)
      throw Error('同步口令至少 12 个字符，建议使用密码管理器生成。');
  }
  async function derive(password,salt) {
    const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},material,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function seal(payload,password) {
    check(password);
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await derive(password,salt);
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(payload)));
    const blob=JSON.stringify({v:1,salt:base64(salt),iv:base64(iv),data:base64(new Uint8Array(ciphertext))});
    if(blob.length>maxBytes)throw Error('同步文件超过 16 MB，请先缩小资料量，或改用同一 Wi-Fi。');
    return blob;
  }
  async function open(blob,password) {
    check(password);
    try {
      if(typeof blob!=='string'||blob.length>maxBytes)throw Error();
      const box=JSON.parse(blob);
      if(box.v!==1||box.salt.length!==24||box.iv.length!==16) throw Error();
      const salt=bytes(box.salt),iv=bytes(box.iv);
      if(salt.length!==16||iv.length!==12)throw Error();
      const key=await derive(password,salt);
      const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,bytes(box.data));
      const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
      if(payload.snapshot?.v!==1||!Array.isArray(payload.snapshot.projects))throw Error();
      return payload;
    } catch {
      throw Error('打不开加密文件。请检查同步口令是否正确，文件是否下载完整。');
    }
  }
  window.deskEnvelope=Object.freeze({seal,open,maxBytes});
})();
