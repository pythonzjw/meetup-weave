// 固定公开请求兼作同意卡与出站白名单；不在这里拼接工作台或聊天内容。
export const peers = [
  {
    name: "Harborlight Library of Things",
    url: "https://harborlight-2nu.pages.dev/harborlight",
    description: "Explore equipment loans for a meetup.",
    request: "What equipment could a community meetup borrow? List loan lengths and deposits, without reserving anything.",
  },
  {
    name: "Lingo Bridge",
    url: "https://lingo-bridge-271272218381.us-central1.run.app/lingo_bridge",
    description: "Translate a sample welcome into Chinese.",
    request: "Translate this friendly invitation into Simplified Chinese: Join us for a community meetup. Everyone is welcome!",
  },
];

export function matchRequest({ kind, peerOrigin, requestText }) {
  if (kind !== "network") return;
  return peers.find(peer => new URL(peer.url).host === peerOrigin && peer.request === requestText);
}
