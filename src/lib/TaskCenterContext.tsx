/**
 * TaskCenterContext — provides taskCenter methods to any panel via React context.
 * Avoids prop-drilling taskCenter through AppShell → Panel → SubComponent.
 */
import { createContext, useContext } from "react";
import type { Task, TaskType } from "./useTaskCenter";

interface TaskCenterAPI {
  addTask: (type: TaskType, label: string) => string;
  updateTask: (id: string, updates: Partial<Task>) => void;
  markNeedsReview: (id: string, reviewAction: string, reviewTarget: string, resultCount?: number) => void;
  markCompleted: (id: string) => void;
  markFailed: (id: string, error: string) => void;
  markCancelled: (id: string, detail?: string) => void;
}

const noop = () => "";
const noopVoid = () => {};

const TaskCenterContext = createContext<TaskCenterAPI>({
  addTask: noop,
  updateTask: noopVoid,
  markNeedsReview: noopVoid,
  markCompleted: noopVoid,
  markFailed: noopVoid,
  markCancelled: noopVoid,
});

export const TaskCenterProvider = TaskCenterContext.Provider;
export const useTaskCenterAPI = () => useContext(TaskCenterContext);
