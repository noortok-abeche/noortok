import { useState, useEffect, useCallback, useRef } from 'react';
import {
  X, Send, LogIn, Heart, Image as ImageIcon, Smile, AtSign, XCircle, Loader2,
} from 'lucide-react';
import type { Video, Comment } from '@/lib/types';
import { supabase } from '@/lib/supabase';

interface CommentsDrawerProps {
  video: Video | null;
  onClose: () => void;
  isGuest?: boolean;
  onGuestAuth?: (mode: 'signup' | 'signin') => void;
  authorName?: string;
  userId?: string;
  onCommentAdded?: (videoId: string, newCount: number) => void;
}

const pink = '#FE2C55';

const EMOJI_LIST = [
  '😀', '😂', '❤️', '🔥', '👏', '👍', '😍', '🙏',
  '😎', '🥰', '😁', '😘', '🤔', '😢', '😡', '💯',
  '🎉', '✨', '🤝', '💪', '🌟', '👀', '🫶', '😅',
  '😴', '🤣', '🙌', '💔', '🥳', '😭', '🎈', '🎁',
];

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'الآن';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} د`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} س`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} ي`;
  const wk = Math.floor(day / 7);
  return `${wk} أ`;
}

export function CommentsDrawer({ video, onClose, isGuest = false, onGuestAuth, authorName = '', userId = '', onCommentAdded }: CommentsDrawerProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [likedComments, setLikedComments] = useState<Set<string>>(new Set());
  const [commentLikes, setCommentLikes] = useState<Record<string, number>>({});
  const [showEmojis, setShowEmojis] = useState(false);
  const [showMentions, setShowMentions] = useState(false);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [videoCommentCount, setVideoCommentCount] = useState(video?.comments_count ?? 0);
  const [replyingTo, setReplyingTo] = useState<Comment | null>(null);
  const [replyText, setReplyText] = useState('');
  const [repliesMap, setRepliesMap] = useState<Record<string, Comment[]>>({});
  const [showReplies, setShowReplies] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadComments = useCallback(async () => {
    if (!video) return;
    setLoading(true);
    const { data } = await supabase
      .from('comments')
      .select('*')
      .eq('video_id', video.id)
      .is('parent_id', null)
      .order('created_at', { ascending: false });
    setComments(data || []);
    if (data) {
      const likesMap: Record<string, number> = {};
      data.forEach((c) => { likesMap[c.id] = c.likes_count ?? 0; });
      setCommentLikes(likesMap);
    }
    setLoading(false);
  }, [video]);

  useEffect(() => {
    if (video) {
      setVideoCommentCount(video.comments_count ?? 0);
      loadComments();
    }
  }, [video, loadComments]);

  const submitComment = async () => {
    if (!video || !userId) return;
    if (!newComment.trim() && !attachedImage) return;
    setSubmitting(true);
    const { data } = await supabase
      .from('comments')
      .insert({
        video_id: video.id,
        author: authorName || 'مستخدم',
        text: newComment.trim(),
        user_id: userId,
        image_url: attachedImage,
      })
      .select()
      .single();
    if (data) {
      setComments((prev) => [data as Comment, ...prev]);
      setCommentLikes((prev) => ({ ...prev, [data.id]: 0 }));
      setNewComment('');
      setAttachedImage(null);
      setShowEmojis(false);
      setShowMentions(false);
      const newCount = (video.comments_count ?? 0) + 1;
      setVideoCommentCount(newCount);
      onCommentAdded?.(video.id, newCount);
      supabase.rpc('increment_comment_count', { p_video_id: video.id }).then(() => {});
    }
    setSubmitting(false);
  };

  const submitReply = async (parentComment: Comment) => {
    if (!video || !userId || !replyText.trim()) return;
    setSubmitting(true);
    const { data } = await supabase
      .from('comments')
      .insert({
        video_id: video.id,
        author: authorName || 'مستخدم',
        text: replyText.trim(),
        user_id: userId,
        parent_id: parentComment.id,
      })
      .select()
      .single();
    if (data) {
      setRepliesMap((prev) => ({
        ...prev,
        [parentComment.id]: [...(prev[parentComment.id] || []), data as Comment],
      }));
      setShowReplies((prev) => new Set(prev).add(parentComment.id));
      setReplyText('');
      setReplyingTo(null);
      const newCount = (video.comments_count ?? 0) + 1;
      setVideoCommentCount(newCount);
      onCommentAdded?.(video.id, newCount);
      supabase.rpc('increment_comment_count', { p_video_id: video.id }).then(() => {});
    }
    setSubmitting(false);
  };

  const loadReplies = async (commentId: string) => {
    const { data } = await supabase
      .from('comments')
      .select('*')
      .eq('parent_id', commentId)
      .order('created_at', { ascending: true });
    if (data) {
      setRepliesMap((prev) => ({ ...prev, [commentId]: data as Comment[] }));
    }
  };

  const toggleReplies = (commentId: string) => {
    setShowReplies((prev) => {
      const next = new Set(prev);
      if (next.has(commentId)) {
        next.delete(commentId);
      } else {
        next.add(commentId);
        if (!repliesMap[commentId]) loadReplies(commentId);
      }
      return next;
    });
  };

  const handleCommentLike = (commentId: string) => {
    if (likedComments.has(commentId)) {
      setLikedComments((prev) => { const n = new Set(prev); n.delete(commentId); return n; });
      setCommentLikes((prev) => ({ ...prev, [commentId]: Math.max(0, (prev[commentId] ?? 0) - 1) }));
      supabase.from('comments').update({ likes_count: Math.max(0, (commentLikes[commentId] ?? 0) - 1) }).eq('id', commentId).then(() => {});
    } else {
      setLikedComments((prev) => new Set(prev).add(commentId));
      setCommentLikes((prev) => ({ ...prev, [commentId]: (prev[commentId] ?? 0) + 1 }));
      supabase.from('comments').update({ likes_count: (commentLikes[commentId] ?? 0) + 1 }).eq('id', commentId).then(() => {});
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;
    setUploading(true);
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `comment-images/${userId}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('videos').upload(path, file, {
      contentType: file.type,
      cacheControl: '3600',
    });
    if (!upErr) {
      const { data } = supabase.storage.from('videos').getPublicUrl(path);
      setAttachedImage(data.publicUrl);
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const insertEmoji = (emoji: string) => {
    setNewComment((prev) => prev + emoji);
    inputRef.current?.focus();
  };

  const insertMention = () => {
    setNewComment((prev) => prev + '@');
    inputRef.current?.focus();
    setShowMentions(false);
  };

  if (!video) return null;

  const totalComments = comments.length || videoCommentCount;
  const hasContent = newComment.trim().length > 0 || attachedImage !== null;
  const canSend = hasContent && !submitting;

  return (
    <div className="fixed inset-0 z-[10600] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md bg-neutral-900 rounded-t-3xl flex flex-col"
        style={{ height: '72vh' }}
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 shrink-0">
          <span className="w-5" />
          <h3 className="text-white font-bold text-base">
            {totalComments} تعليق
          </h3>
          <button onClick={onClose} className="text-white/60 hover:text-white transition-colors active:scale-90">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Comments list */}
        <div className="flex-1 overflow-y-auto px-5 py-3 no-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            </div>
          ) : comments.length === 0 ? (
            <div className="text-center py-16 text-white/40">
              <p className="text-sm font-medium">لا توجد تعليقات بعد</p>
              <p className="text-xs mt-1.5">كن أول من يعلق!</p>
            </div>
          ) : (
            <div className="space-y-5">
              {comments.map((comment) => {
                const isLiked = likedComments.has(comment.id);
                const likeCount = commentLikes[comment.id] ?? 0;
                const replies = repliesMap[comment.id] || [];
                const repliesVisible = showReplies.has(comment.id);
                const isReplying = replyingTo?.id === comment.id;
                return (
                  <div key={comment.id} className="flex gap-3">
                    {/* Avatar */}
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-neutral-600 to-neutral-800 flex items-center justify-center shrink-0 text-white font-bold text-sm overflow-hidden">
                      <span>{comment.author?.charAt(0) ?? '?'}</span>
                    </div>

                    {/* Comment body */}
                    <div className="flex-1 min-w-0">
                      <p className="text-white/50 text-xs font-semibold mb-0.5">{comment.author || 'مستخدم'}</p>
                      <p className="text-white text-sm leading-relaxed break-words">{comment.text}</p>

                      {/* Attached image */}
                      {comment.image_url && (
                        <div className="mt-2 rounded-xl overflow-hidden max-w-[200px]">
                          <img
                            src={comment.image_url}
                            alt="attached"
                            className="w-full h-auto object-cover rounded-xl"
                            loading="lazy"
                          />
                        </div>
                      )}

                      {/* Meta row: time + reply + likes */}
                      <div className="flex items-center gap-4 mt-1.5">
                        <span className="text-white/40 text-[11px]">{timeAgo(comment.created_at)}</span>
                        <button
                          onClick={() => setReplyingTo(isReplying ? null : comment)}
                          className={`text-[11px] font-semibold transition-colors ${isReplying ? 'text-white' : 'text-white/40 hover:text-white/70'}`}
                        >
                          رد
                        </button>
                        {likeCount > 0 && (
                          <span className="flex items-center gap-1 text-white/40 text-[11px]">
                            <Heart className={`w-2.5 h-2.5 ${isLiked ? 'fill-red-500 text-red-500' : ''}`} />
                            {likeCount}
                          </span>
                        )}
                      </div>

                      {/* Reply input */}
                      {isReplying && (
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="text"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                submitReply(comment);
                              }
                            }}
                            placeholder={`الرد على ${comment.author}...`}
                            className="flex-1 bg-neutral-800 text-white rounded-full px-3 py-2 text-sm outline-none placeholder:text-white/30"
                            dir="rtl"
                            autoFocus
                          />
                          <button
                            onClick={() => submitReply(comment)}
                            disabled={!replyText.trim() || submitting}
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-transform disabled:opacity-30"
                            style={{ backgroundColor: pink }}
                          >
                            <Send className="w-3.5 h-3.5 text-white" />
                          </button>
                          <button
                            onClick={() => { setReplyingTo(null); setReplyText(''); }}
                            className="text-white/40 text-xs"
                          >
                            إلغاء
                          </button>
                        </div>
                      )}

                      {/* Toggle replies */}
                      {replies.length > 0 && !repliesVisible && (
                        <button
                          onClick={() => toggleReplies(comment.id)}
                          className="mt-2 text-white/40 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <span className="h-3 w-6 border-r border-t border-white/20" />
                          عرض {replies.length} {replies.length === 1 ? 'رد' : 'ردود'}
                        </button>
                      )}
                      {replies.length > 0 && repliesVisible && (
                        <button
                          onClick={() => toggleReplies(comment.id)}
                          className="mt-2 text-white/40 text-[11px] font-semibold"
                        >
                          إخفاء الردود
                        </button>
                      )}

                      {/* Replies list */}
                      {repliesVisible && replies.length > 0 && (
                        <div className="mt-2 space-y-3 pr-2 border-r border-white/10">
                          {replies.map((reply) => (
                            <div key={reply.id} className="flex gap-2">
                              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-neutral-600 to-neutral-800 flex items-center justify-center shrink-0 text-white font-bold text-xs overflow-hidden">
                                <span>{reply.author?.charAt(0) ?? '?'}</span>
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-white/50 text-xs font-semibold mb-0.5">{reply.author || 'مستخدم'}</p>
                                <p className="text-white text-sm leading-relaxed break-words">{reply.text}</p>
                                <span className="text-white/40 text-[11px] mt-0.5 block">{timeAgo(reply.created_at)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Like button */}
                    <button
                      onClick={() => handleCommentLike(comment.id)}
                      className="flex flex-col items-center gap-0.5 pt-1 shrink-0 active:scale-90 transition-transform"
                    >
                      <Heart
                        className={`w-4 h-4 transition-all ${isLiked ? 'fill-red-500 text-red-500 scale-110' : 'text-white/40'}`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Emoji picker panel */}
        {showEmojis && (
          <div className="border-t border-neutral-800 px-4 py-3 shrink-0" dir="ltr">
            <div className="grid grid-cols-8 gap-1.5 max-h-32 overflow-y-auto no-scrollbar">
              {EMOJI_LIST.map((emoji, i) => (
                <button
                  key={i}
                  onClick={() => insertEmoji(emoji)}
                  className="w-8 h-8 flex items-center justify-center text-xl rounded-lg hover:bg-neutral-800 transition-colors active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mention suggestions panel */}
        {showMentions && (
          <div className="border-t border-neutral-800 px-4 py-3 shrink-0">
            <p className="text-white/40 text-xs mb-2">اكتب اسم المستخدم بعد @</p>
            <button
              onClick={insertMention}
              className="w-full flex items-center gap-2 py-2 px-3 rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-neutral-700 flex items-center justify-center">
                <AtSign className="w-3.5 h-3.5 text-white/60" />
              </div>
              <span className="text-white/70 text-sm">إشارة إلى مستخدم</span>
            </button>
          </div>
        )}

        {/* Attached image preview */}
        {attachedImage && (
          <div className="border-t border-neutral-800 px-4 pt-3 shrink-0">
            <div className="relative inline-block">
              <img
                src={attachedImage}
                alt="preview"
                className="w-20 h-20 object-cover rounded-xl"
              />
              <button
                onClick={() => setAttachedImage(null)}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/70 flex items-center justify-center active:scale-90 transition-transform"
              >
                <XCircle className="w-4 h-4 text-white" />
              </button>
            </div>
          </div>
        )}

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImagePick}
        />

        {/* Input bar */}
        {isGuest ? (
          <div className="border-t border-neutral-800 p-4 shrink-0">
            <div className="text-center">
              <p className="text-white/60 text-sm mb-3">افتح حسابك في NoorTok عشان تعلق</p>
              <div className="flex gap-2">
                <button
                  onClick={() => onGuestAuth?.('signup')}
                  className="flex-1 py-3 rounded-xl text-white font-bold text-sm transition-transform active:scale-95"
                  style={{ backgroundColor: pink }}
                >
                  إنشاء حساب
                </button>
                <button
                  onClick={() => onGuestAuth?.('signin')}
                  className="flex-1 py-3 rounded-xl bg-neutral-800 text-white font-bold text-sm hover:bg-neutral-700 transition-colors flex items-center justify-center gap-1.5"
                >
                  <LogIn className="w-4 h-4" />
                  دخول
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="border-t border-neutral-800 px-3 py-2.5 shrink-0">
            {/* Row 1: text input + send button */}
            <div className="flex items-center gap-2">
              {/* User avatar */}
              <div className="w-7 h-7 rounded-full bg-neutral-700 flex items-center justify-center shrink-0 overflow-hidden">
                <span className="text-white text-[10px] font-bold">{authorName?.charAt(0) ?? '?'}</span>
              </div>

              {/* Text input with inline action icons */}
              <div className="flex-1 relative flex items-center bg-neutral-800 rounded-full min-w-0">
                <input
                  ref={inputRef}
                  type="text"
                  placeholder="Ajouter un commentaire..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitComment();
                    }
                  }}
                  className="flex-1 bg-transparent text-white rounded-full px-4 py-2.5 text-sm outline-none placeholder:text-white/30 min-w-0"
                  dir="rtl"
                />
                {/* Inline icons inside input */}
                <button
                  onClick={() => { setShowEmojis(!showEmojis); setShowMentions(false); }}
                  className={`w-7 h-7 flex items-center justify-center shrink-0 mr-0.5 transition-all active:scale-90 ${
                    showEmojis ? 'text-white' : 'text-white/40 hover:text-white/70'
                  }`}
                >
                  <Smile className="w-4.5 h-4.5" style={{ width: 18, height: 18 }} />
                </button>
                <button
                  onClick={() => { setShowMentions(!showMentions); setShowEmojis(false); }}
                  className={`w-7 h-7 flex items-center justify-center shrink-0 mr-0.5 transition-all active:scale-90 ${
                    showMentions ? 'text-white' : 'text-white/40 hover:text-white/70'
                  }`}
                >
                  <AtSign className="w-4.5 h-4.5" style={{ width: 18, height: 18 }} />
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="w-7 h-7 flex items-center justify-center shrink-0 mr-1 transition-all active:scale-90 disabled:opacity-40"
                >
                  {uploading ? (
                    <Loader2 className="w-4.5 h-4.5 animate-spin" style={{ width: 18, height: 18 }} />
                  ) : (
                    <ImageIcon className="w-4.5 h-4.5 text-white/40 hover:text-white/70 transition-colors" style={{ width: 18, height: 18 }} />
                  )}
                </button>
              </div>

              {/* Send button - always visible, prominent */}
              <button
                onClick={submitComment}
                disabled={!canSend}
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90 disabled:opacity-20 disabled:cursor-not-allowed"
                style={{ backgroundColor: canSend ? pink : 'rgba(255,255,255,0.08)' }}
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 text-white animate-spin" />
                ) : (
                  <Send className="w-4 h-4 text-white" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
