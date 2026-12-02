import React, { useState } from 'react';
import {
  CarFront,
  Check,
  Navigation,
  RefreshCw,
  Send,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { MpChatMessage, RemotePlayerHud } from '../types/game';

interface MultiplayerModalProps {
  connected: boolean;
  room: string;
  playerName: string;
  playerX: number;
  playerZ: number;
  players: RemotePlayerHud[];
  chat: MpChatMessage[];
  onRename: (name: string) => void;
  onSwitchRoom: (room: string) => void;
  onSendChat: (text: string) => void;
  onTeleportToPlayer: (id: string) => void;
  onReconnect: () => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  connected,
  room,
  playerName,
  playerX,
  playerZ,
  players,
  chat,
  onRename,
  onSwitchRoom,
  onSendChat,
  onTeleportToPlayer,
  onReconnect,
  onClose,
}) => {
  const [nameDraft, setNameDraft] = useState(playerName);
  const [roomDraft, setRoomDraft] = useState(room);
  const [chatDraft, setChatDraft] = useState('');

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim()) onRename(nameDraft.trim());
  };

  const handleRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomDraft.trim()) onSwitchRoom(roomDraft.trim());
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    onSendChat(chatDraft.trim());
    setChatDraft('');
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/86 p-4 pointer-events-auto">
      <div className="w-full max-w-3xl bg-[#0b111c] border border-sky-400/40 rounded-2xl p-5 shadow-2xl flex flex-col gap-4 max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold">
              {connected ? (
                <span className="text-emerald-400 flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>已連線至雲端房間：{room}</span>
                </span>
              ) : (
                <span className="text-amber-300 flex items-center gap-1">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>正在連線多人伺服器...</span>
                </span>
              )}
            </div>
            <h2 className="text-xl font-black text-white mt-0.5 font-display">
              布袋線上多人連線 · 隊友即時飆車與聊天 ({players.length + 1} 人在線)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {!connected && (
              <button
                type="button"
                onClick={onReconnect}
                className="h-9 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重連</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-lg bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Nickname & Room Forms */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={16}
              placeholder="設定線上暱稱"
              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>改名</span>
            </button>
          </form>

          <form onSubmit={handleRoomSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={roomDraft}
              onChange={(e) => setRoomDraft(e.target.value)}
              maxLength={20}
              placeholder="輸入房間代碼 (例 budai-main)"
              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white font-mono-num placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black cursor-pointer shrink-0"
            >
              進房
            </button>
          </form>
        </div>

        {/* Split Body: Left Remote Players Roster + Right Live Squad Chat */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0 flex-1">
          {/* Remote Players */}
          <div className="flex flex-col bg-[#080c14] border border-white/10 rounded-xl p-3 min-h-[220px] max-h-[300px]">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300 pb-2 border-b border-white/8">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-sky-400" />
                <span>同房玩家列表</span>
              </span>
              <span className="text-[11px] text-slate-400">可與同一房朋友同圖飆車</span>
            </div>

            <div className="mt-2 space-y-2 overflow-y-auto flex-1 pr-1">
              <div className="p-2.5 rounded-lg bg-[#0f172a] border border-amber-400/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-300 truncate">{playerName} (你)</div>
                  <div className="text-[11px] text-slate-400">房間 {room} · 即時同步位置中</div>
                </div>
                <span className="text-[11px] font-bold text-emerald-400 shrink-0">本機</span>
              </div>

              {players.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center leading-relaxed">
                  目前房間內還沒有其他玩家。
                  <br />
                  把上方房間代碼「<strong className="text-sky-300">{room}</strong>」分享給朋友開啟同頁就能即時會合！
                </div>
              ) : (
                players.map((p) => {
                  const dist = Math.round(Math.hypot(p.x - playerX, p.z - playerZ));
                  return (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-lg bg-[#0b111c] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                          <span className="truncate">{p.name}</span>
                          <span className="text-[10px] text-sky-300 shrink-0">
                            ({p.protagonist === 'ahhai' ? '阿海' : '小嵐'})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                          <span>{p.district}</span>
                          <span>·</span>
                          <span className="font-mono-num">{dist}m</span>
                          {p.inVehicle && (
                            <span className="text-amber-300 flex items-center gap-0.5">
                              <CarFront className="w-3 h-3" />
                              {p.vehicleName || '駕車'}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onTeleportToPlayer(p.id);
                          onClose();
                        }}
                        className="h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>會合</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Squad Chat */}
          <div className="flex flex-col bg-[#080c14] border border-white/10 rounded-xl p-3 min-h-[220px] max-h-[300px]">
            <div className="text-xs font-bold text-slate-300 pb-2 border-b border-white/8">
              隊友即時聊天頻道
            </div>

            <div className="mt-2 space-y-1.5 overflow-y-auto flex-1 pr-1 text-xs">
              {chat.length === 0 ? (
                <div className="text-slate-500 py-8 text-center">尚未有聊天訊息，發句話打招呼吧！</div>
              ) : (
                chat.map((c) => (
                  <div key={c.id} className="leading-relaxed break-words">
                    <span className="font-bold text-sky-300">{c.senderName}：</span>
                    <span className="text-slate-200">{c.text}</span>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleChatSubmit} className="mt-2 flex items-center gap-1.5 pt-2 border-t border-white/8">
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                disabled={!connected}
                maxLength={120}
                placeholder={connected ? '輸入房間聊天訊息...' : '連線中...'}
                className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#0b111c] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                disabled={!connected || !chatDraft.trim()}
                className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>送出</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
