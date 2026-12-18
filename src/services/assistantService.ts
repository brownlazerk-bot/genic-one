import type {
  AiConversation,
  AiMessage,
  ConversationDetailResponse,
  StreamCallbacks,
} from '../types/assistant';

async function parseJsonOrThrow<T>(response: Response, fallbackMessage: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || fallbackMessage);
  }
  return body;
}

export async function fetchConversations(
  accessToken: string
): Promise<AiConversation[]> {
  const response = await fetch('/api/assistant/conversations', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ conversations: AiConversation[] }>(
    response,
    'Unable to load conversations.'
  );
  return data.conversations;
}

export async function createConversation(
  accessToken: string,
  title?: string
): Promise<AiConversation> {
  const response = await fetch('/api/assistant/conversations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(title ? { title } : {}),
  });

  const data = await parseJsonOrThrow<{ conversation: AiConversation }>(
    response,
    'Unable to create conversation.'
  );
  return data.conversation;
}

export async function fetchConversationDetail(
  accessToken: string,
  conversationId: string
): Promise<ConversationDetailResponse> {
  const response = await fetch(
    `/api/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'same-origin',
    }
  );

  return parseJsonOrThrow<ConversationDetailResponse>(
    response,
    'Unable to load conversation.'
  );
}

export async function renameConversation(
  accessToken: string,
  conversationId: string,
  title: string
): Promise<AiConversation> {
  const response = await fetch(
    `/api/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'same-origin',
      body: JSON.stringify({ title }),
    }
  );

  const data = await parseJsonOrThrow<{ conversation: AiConversation }>(
    response,
    'Unable to rename conversation.'
  );
  return data.conversation;
}

export async function deleteConversation(
  accessToken: string,
  conversationId: string
): Promise<string> {
  const response = await fetch(
    `/api/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'same-origin',
    }
  );

  const data = await parseJsonOrThrow<{ deletedId: string }>(
    response,
    'Unable to delete conversation.'
  );
  return data.deletedId;
}

export async function streamAssistantMessage(params: {
  accessToken: string;
  conversationId: string;
  content: string;
  retryMessageId?: string;
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<void> {
  const response = await fetch(
    `/api/assistant/conversations/${encodeURIComponent(params.conversationId)}/messages`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${params.accessToken}`,
      },
      credentials: 'same-origin',
      signal: params.signal,
      body: JSON.stringify({
        content: params.content,
        retryMessageId: params.retryMessageId,
        stream: true,
      }),
    }
  );

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text/event-stream')) {
    const errBody = (await response.json().catch(() => ({}))) as {
      code?: string;
      error?: string;
      userMessage?: AiMessage;
      conversationTitle?: string;
    };
    const errMsg = errBody.error || 'Unable to generate assistant response.';
    params.callbacks.onError?.({
      code: errBody.code,
      error: errMsg,
      userMessage: errBody.userMessage,
      conversationTitle: errBody.conversationTitle,
    });
    return;
  }

  if (!response.body) {
    params.callbacks.onError?.({
      error: 'Streaming response body was unavailable.',
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let receivedTerminalEvent = false;
  let lastUserMessage: AiMessage | undefined;
  let lastConversationTitle: string | undefined;

  const dispatchBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    if (eventName === 'start') {
      const startPayload = parsed as {
        userMessage: AiMessage;
        conversationTitle: string;
        usedMemoryCount: number;
      };
      lastUserMessage = startPayload.userMessage;
      lastConversationTitle = startPayload.conversationTitle;
      params.callbacks.onStart?.(startPayload);
    } else if (eventName === 'tool') {
      params.callbacks.onTool?.(
        parsed as {
          action: NonNullable<
            AiMessage['metadata']['productivity_actions']
          >[number];
        }
      );
    } else if (eventName === 'delta') {
      const deltaObj = parsed as { text?: string };
      if (typeof deltaObj.text === 'string') {
        params.callbacks.onDelta?.(deltaObj.text);
      }
    } else if (eventName === 'done') {
      receivedTerminalEvent = true;
      params.callbacks.onDone?.(
        parsed as {
          userMessage: AiMessage;
          assistantMessage: AiMessage;
          conversationTitle: string;
          memorySuggestion: NonNullable<
            AiMessage['metadata']['memory_suggestion']
          > | null;
          autoSavedMemory: NonNullable<
            AiMessage['metadata']['auto_saved_memory']
          > | null;
          productivityActions?: AiMessage['metadata']['productivity_actions'];
        }
      );
    } else if (eventName === 'error') {
      receivedTerminalEvent = true;
      params.callbacks.onError?.(
        parsed as {
          code?: string;
          error: string;
          userMessage?: AiMessage;
          conversationTitle?: string;
        }
      );
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      if (block.trim()) {
        dispatchBlock(block);
      }
    }
  }

  if (buffer.trim()) {
    dispatchBlock(buffer);
  }

  if (!receivedTerminalEvent && !params.signal?.aborted) {
    params.callbacks.onError?.({
      code: 'STREAM_ENDED_EARLY',
      error: 'The assistant response ended unexpectedly before completing. Please retry.',
      userMessage: lastUserMessage,
      conversationTitle: lastConversationTitle,
    });
  }
}
