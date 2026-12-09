export const CORE_BUILD='deli-core-20261209c';
export const RELOAD_MESSAGE='填写核心与界面不一致，已停止操作。请在 Chrome 扩展管理页对本插件点击“重新加载”，再回申请表打开插件；不需要刷新申请表。';
export function verifyCore(info){
  if(info?.backgroundBuild!==CORE_BUILD||info?.engineBuild!==CORE_BUILD)throw Error(RELOAD_MESSAGE);
}
