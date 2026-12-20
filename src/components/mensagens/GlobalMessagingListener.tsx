'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { invalidateNavigationStats, loadCurrentUserOnce } from '@/lib/navigation/client-data';
import { notifyNewMessage } from '@/lib/notifications/desktop';
import { playNotificationChime } from '@/lib/notifications/sound';
import { toast } from 'sonner';
import { MessageSquare } from 'lucide-react';

export function GlobalMessagingListener() {
  const router = useRouter();

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;

    // 1. Ouve mensagens enviadas pelo Service Worker quando um Web Push chega
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PLAY_NOTIFICATION_SOUND') {
        playNotificationChime();
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    // 2. Ouve eventos Realtime do Supabase no canal privativo do usuário
    loadCurrentUserOnce()
      .then((user) => {
        if (!user?.id || !user?.tenantId) return;

        const channelName = `user_${user.tenantId}_${user.id}`;
        channel = supabase.channel(channelName);

        channel
          .on('broadcast', { event: 'new_message' }, (payload: { payload?: { senderId?: string; isGroup?: boolean; conversationTitle?: string; senderName?: string; conteudo?: string; conversationId?: string } }) => {
            const data = payload.payload;
            if (!data || data.senderId === user.id) return;

            invalidateNavigationStats();

            // Se o usuário já estiver na tela de mensagens, o MensagensClient trata o evento
            if (typeof window !== 'undefined' && window.location.pathname.startsWith('/mensagens')) {
              return;
            }

            const senderTitle = data.isGroup
              ? `${data.conversationTitle || 'Grupo'} (${data.senderName || ''})`
              : (data.senderName || 'Nova mensagem');

            // Notificação nativa no Desktop (Windows/OS) + Som Corporativo
            const msgBody = data.conteudo || '';
            notifyNewMessage({
              title: senderTitle,
              body: msgBody,
              conversationId: data.conversationId,
              onClick: () => {
                router.push(`/mensagens?c=${data.conversationId}`);
              },
            });

            // Toast interativo na tela
            toast(senderTitle, {
              description:
                msgBody.length > 70 ? `${msgBody.substring(0, 70)}...` : msgBody,
              icon: <MessageSquare className="w-4 h-4 text-emerald-400" />,
              duration: 8000,
              action: {
                label: 'Ver',
                onClick: () => {
                  router.push(`/mensagens?c=${data.conversationId}`);
                },
              },
            });
          })
          .subscribe();
      })
      .catch(() => {});

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [router]);

  return null;
}
