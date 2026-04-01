/**
 * TaskCenterContext — provides taskCenter methods to any panel via React context.
 * Avoids prop-drilling taskCenter through AppShell → Panel → SubComponent.
 */
import { createContext, useContext } from "react";
import type { TaskType } from "./useTaskCenter";

interface TaskCenterAPI {
  addTask: (type: TaskType, label: string) => string;
  markNeedsReview: (id: string, reviewAction: string, reviewTarget: string, resultCount?: number) => void;
  markCompleted: (id: string) => void;
  markFailed: (id: string, error: string) => void;
}

const noop = () => "";
const noopVoid = () => {};

const TaskCenterContext = createContext<TaskCenterAPI>({
  addTask: noop,
  markNeedsReview: noopVoid,
  markCompleted: noopVoid,
  markFailed: noopVoid,
});

export const TaskCenterProvider = TaskCenterContext.Provider;
export const useTaskCenterAPI = () => useContext(TaskCenterContext);
