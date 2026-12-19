import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { MessageSquareText, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ErrorAlert,
} from '../components/Primitives';
import { extractApiErrorMessage, useApiClient } from '../config/api';
import type { AskQuestionResult, PresetQuestionType } from '../types/api';

const PRESET_QUESTIONS: Array<{
  type: PresetQuestionType;
  label: string;
  description: string;
}> = [
  {
    type: 'top_service',
    label: 'What is my top spending service?',
    description: 'Ranks services by total cost in the latest period.',
  },
  {
    type: 'month_comparison',
    label: 'How does this period compare to last period?',
    description: 'Compares current billing period against the previous period.',
  },
  {
    type: 'environment_spend',
    label: 'How is spending split across environments?',
    description: 'Breaks down costs across dev, prod, staging, and Untagged.',
  },
  {
    type: 'project_spend',
    label: 'Which projects cost the most?',
    description: 'Shows top projects/applications from normalized tags.',
  },
  {
    type: 'biggest_concern',
    label: 'What is my biggest cost concern right now?',
    description: 'Surfaces highest-severity anomaly or primary cost driver.',
  },
  {
    type: 'spend_increase',
    label: 'Where did spending increase unexpectedly?',
    description: 'Summarizes detected anomalies and period-over-period changes.',
  },
];

export function AskPage() {
  const api = useApiClient();
  const [activeType, setActiveType] = useState<PresetQuestionType | null>(null);

  const askMutation = useMutation({
    mutationFn: (questionType: PresetQuestionType) =>
      api.post<AskQuestionResult>('/ai/ask', { questionType }),
  });

  function handleAsk(type: PresetQuestionType) {
    setActiveType(type);
    askMutation.mutate(type);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Ask CloudSpend</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Select a predefined question. CloudSpend calculates verified numbers from MongoDB first, then summarizes them.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {PRESET_QUESTIONS.map((q) => (
          <Card
            key={q.type}
            className={`p-4 transition-colors ${
              activeType === q.type
                ? 'border-indigo-500 ring-1 ring-indigo-500'
                : 'hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{q.label}</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{q.description}</p>
            <Button
              size="sm"
              variant={activeType === q.type ? 'primary' : 'secondary'}
              className="mt-3"
              disabled={askMutation.isPending}
              onClick={() => handleAsk(q.type)}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Ask
            </Button>
          </Card>
        ))}
      </div>

      {askMutation.isError && (
        <ErrorAlert message={extractApiErrorMessage(askMutation.error)} />
      )}

      {askMutation.isPending && (
        <Card className="p-6 text-sm text-slate-600 dark:text-slate-300">
          Calculating verified metrics and generating answer...
        </Card>
      )}

      {askMutation.data && !askMutation.isPending && (
        <Card>
          <CardHeader
            title="Answer"
            action={
              <Badge variant={askMutation.data.usedFallback ? 'neutral' : 'info'}>
                <Sparkles className="mr-1 h-3 w-3" />
                {askMutation.data.usedFallback ? 'Deterministic Fallback' : askMutation.data.provider}
              </Badge>
            }
          />
          <div className="space-y-4 p-5">
            <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
              {askMutation.data.answer}
            </p>
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Verified Supporting Data
              </h4>
              <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-4 text-xs text-slate-100">
                {JSON.stringify(askMutation.data.supportingData, null, 2)}
              </pre>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
