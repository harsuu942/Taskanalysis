"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { User, Task, Client, Project, ProductIdea, LearningItem } from "@/types";
import { computeDailyProductivity, matchesTaskDateFilter } from "@/lib/productivity";
import Navbar from "@/components/Navbar";
import LoginView from "@/components/LoginView";
import TaskListView from "@/components/TaskListView";
import ClientsView from "@/components/ClientsView";
import ProjectsView from "@/components/ProjectsView";
import RecurringTasksView from "@/components/RecurringTasksView";
import ProductIdeasView from "@/components/ProductIdeasView";
import LearningHubView from "@/components/LearningHubView";
import TaskModal from "@/components/TaskModal";
import TaskDetailDrawer from "@/components/TaskDetailDrawer";
import SettingsModal from "@/components/SettingsModal";

export default function Home() {
  // Authenticated user session state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  // Check saved session on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("task_studio_user");
      if (stored) {
        const user = JSON.parse(stored);
        if (user && user.id) {
          setCurrentUser(user);
        }
      }
    } catch (e) {
      console.error("Session restore error:", e);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  const handleLogin = (user: User) => {
    setCurrentUser(user);
    try {
      localStorage.setItem("task_studio_user", JSON.stringify(user));
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = () => {
    if (confirm("Are you sure you want to sign out?")) {
      setCurrentUser(null);
      try {
        localStorage.removeItem("task_studio_user");
      } catch (e) {
        console.error(e);
      }
    }
  };

  const [activeTab, setActiveTab] = useState<string>("tasks");
  const [loading, setLoading] = useState(true);

  // Data States
  const [tasks, setTasks] = useState<Task[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [ideas, setIdeas] = useState<ProductIdea[]>([]);
  const [learningItems, setLearningItems] = useState<LearningItem[]>([]);

  // Modals & Drawers
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<Task | null>(null);
  const [taskModalInitialClientId, setTaskModalInitialClientId] = useState<string>("");
  const [taskModalInitialLearningItemId, setTaskModalInitialLearningItemId] = useState<string>("");
  const [taskModalInitialProductIdeaId, setTaskModalInitialProductIdeaId] = useState<string>("");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const selectedTaskIdRef = useRef<string | null>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Task Selection Handlers
  const handleSelectTask = useCallback((task: Task) => {
    selectedTaskIdRef.current = task.id;
    setSelectedTask(task);
  }, []);

  const handleCloseTaskDrawer = useCallback(() => {
    selectedTaskIdRef.current = null;
    setSelectedTask(null);
  }, []);

  const lastTasksFetchRef = useRef<number>(0);

  // Fetch Tasks
  const fetchTasks = useCallback(async () => {
    try {
      lastTasksFetchRef.current = Date.now();
      const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/tasks", {
        headers: { "x-timezone": userTimezone },
      });
      const data = await res.json();
      if (res.ok) {
        const list: Task[] = data.tasks || [];
        setTasks(list);
        if (selectedTaskIdRef.current) {
          const updated = list.find((t) => t.id === selectedTaskIdRef.current);
          if (updated) setSelectedTask(updated);
        }
      }
    } catch (e) {
      console.error("fetchTasks error:", e);
    }
  }, []);

  // Auto-refresh when tab gains focus, visibility changes, or day rolls over (throttled to avoid redundant fetches after dialogs)
  useEffect(() => {
    let lastDateStr = new Date().toDateString();

    const checkAndRefresh = () => {
      const currentDateStr = new Date().toDateString();
      const elapsed = Date.now() - lastTasksFetchRef.current;
      if (document.visibilityState === "visible" && (currentDateStr !== lastDateStr || elapsed > 60000)) {
        lastDateStr = currentDateStr;
        fetchTasks();
      }
    };

    window.addEventListener("focus", checkAndRefresh);
    document.addEventListener("visibilitychange", checkAndRefresh);

    // Periodic check every 5 minutes in case the tab is kept open overnight
    const interval = setInterval(() => {
      const currentDateStr = new Date().toDateString();
      if (currentDateStr !== lastDateStr) {
        lastDateStr = currentDateStr;
        fetchTasks();
      }
    }, 5 * 60 * 1000);

    return () => {
      window.removeEventListener("focus", checkAndRefresh);
      document.removeEventListener("visibilitychange", checkAndRefresh);
      clearInterval(interval);
    };
  }, [fetchTasks]);

  // Fetch Clients
  const fetchClients = useCallback(async () => {
    try {
      const res = await fetch("/api/clients");
      const data = await res.json();
      if (res.ok) setClients(data.clients || []);
    } catch (e) {
      console.error("fetchClients error:", e);
    }
  }, []);

  // Fetch Projects
  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      if (res.ok) setProjects(data.projects || []);
    } catch (e) {
      console.error("fetchProjects error:", e);
    }
  }, []);

  // Fetch Product Ideas
  const fetchIdeas = useCallback(async () => {
    try {
      const res = await fetch("/api/ideas");
      const data = await res.json();
      if (res.ok) setIdeas(data.ideas || []);
    } catch (e) {
      console.error("fetchIdeas error:", e);
    }
  }, []);

  // Fetch Learning Hub items
  const fetchLearning = useCallback(async () => {
    try {
      const res = await fetch("/api/learning");
      const data = await res.json();
      if (res.ok) setLearningItems(data.items || []);
    } catch (e) {
      console.error("fetchLearning error:", e);
    }
  }, []);

  // Initial Load
  useEffect(() => {
    async function loadAll() {
      setLoading(true);
      await Promise.all([
        fetchTasks(),
        fetchClients(),
        fetchProjects(),
        fetchIdeas(),
        fetchLearning(),
      ]);
      setLoading(false);
    }
    loadAll();
  }, [fetchTasks, fetchClients, fetchProjects, fetchIdeas, fetchLearning]);

  // Timer Action handler (Optimistic UI update for instant Start/Pause/Complete)
  const handleTimerAction = async (
    taskId: string,
    action: "start" | "hold" | "resume" | "stop" | "complete"
  ) => {
    if (!currentUser) return;

    const nextStatus =
      action === "start" || action === "resume"
        ? "IN_PROGRESS"
        : action === "hold"
        ? "ON_HOLD"
        : "COMPLETED";
    const nextRunning = action === "start" || action === "resume";

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              employeeStatus: nextStatus as any,
              isTimerRunning: nextRunning,
              ...(action === "complete" ? { adminStatus: "PENDING_REVIEW" as any } : {}),
            }
          : t
      )
    );
    if (selectedTaskIdRef.current === taskId) {
      setSelectedTask((prev) =>
        prev
          ? {
              ...prev,
              employeeStatus: nextStatus as any,
              isTimerRunning: nextRunning,
            }
          : null
      );
    }

    try {
      const res = await fetch(`/api/tasks/${taskId}/timer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, userId: currentUser.id }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.task) {
          setTasks((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, ...data.task } : t))
          );
          if (selectedTaskIdRef.current === taskId) {
            setSelectedTask((prev) => (prev ? { ...prev, ...data.task } : null));
          }
        }
      } else {
        await fetchTasks();
      }
    } catch (e) {
      console.error(e);
      await fetchTasks();
    }
  };

  // Task Status Change handler (for Drag and Drop Kanban & quick status toggles)
  const handleTaskStatusChange = async (
    taskId: string,
    newEmployeeStatus: string,
    newAdminStatus?: string
  ) => {
    if (!currentUser) return;
    // 1. Instant optimistic update
    const targetTask = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) => {
        if (
          t.id === taskId ||
          (targetTask?.parentRecurringId && t.parentRecurringId === targetTask.parentRecurringId)
        ) {
          return {
            ...t,
            employeeStatus: newEmployeeStatus as any,
            adminStatus: (newAdminStatus || t.adminStatus) as any,
            isTimerRunning: newEmployeeStatus === "IN_PROGRESS" ? true : false,
          };
        }
        return t;
      })
    );

    // 2. Synchronize with backend in background
    try {
      const res = await fetch(`/api/tasks/${taskId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          role: currentUser.role,
          employeeStatus: newEmployeeStatus,
          adminStatus: newAdminStatus,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.task) {
          setTasks((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, ...data.task } : t))
          );
        }
      } else {
        await fetchTasks();
      }
    } catch (e) {
      console.error("handleTaskStatusChange error:", e);
      await fetchTasks();
    }
  };

  // Admin Approve handler
  const handleAdminApprove = async (taskId: string) => {
    if (!currentUser) return;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, adminStatus: "FINAL_COMPLETED", employeeStatus: "COMPLETED" }
          : t
      )
    );
    try {
      const res = await fetch(`/api/tasks/${taskId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          role: currentUser.role,
          adminStatus: "FINAL_COMPLETED",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.task) {
          setTasks((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, ...data.task } : t))
          );
        }
      } else {
        await fetchTasks();
      }
    } catch (e) {
      console.error(e);
      await fetchTasks();
    }
  };

  // Delete Task (Instant Optimistic UI Deletion <16ms)
  const handleDeleteTask = async (taskId: string) => {
    if (!currentUser) return;
    if (!confirm("Are you sure you want to delete this task?")) return;

    // 1. Instant optimistic removal from UI
    setSelectedTask(null);
    selectedTaskIdRef.current = null;
    const taskToDelete = tasks.find((t) => t.id === taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));

    // 2. Perform background delete
    try {
      const res = await fetch(
        `/api/tasks/${taskId}?userId=${currentUser.id}&role=${currentUser.role}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        if (taskToDelete) {
          setTasks((prev) => [...prev, taskToDelete]);
        }
        console.error("Delete task failed:", await res.text());
      }
    } catch (e) {
      console.error("Delete task error:", e);
      if (taskToDelete) {
        setTasks((prev) => [...prev, taskToDelete]);
      }
    }
  };

  // Delete Product Idea (Instant Optimistic UI Deletion <50ms)
  const handleDeleteIdea = async (ideaId: string) => {
    setIdeas((prev) => prev.filter((i) => i.id !== ideaId));
    try {
      const res = await fetch(`/api/ideas/${ideaId}`, { method: "DELETE" });
      if (!res.ok) {
        await fetchIdeas();
      }
    } catch (err) {
      console.error("Delete idea error:", err);
      await fetchIdeas();
    }
  };

  // Delete Learning Resource (Instant Optimistic UI Deletion <50ms)
  const handleDeleteLearningItem = async (itemId: string) => {
    setLearningItems((prev) => prev.filter((i) => i.id !== itemId));
    try {
      const res = await fetch(`/api/learning/${itemId}`, { method: "DELETE" });
      if (!res.ok) {
        await fetchLearning();
      }
    } catch (err) {
      console.error("Delete learning item error:", err);
      await fetchLearning();
    }
  };

  // Derived KPI Metrics
  const activeRunningTask = tasks.find((t) => t.isTimerRunning);
  const todayTasks = useMemo(() => {
    return tasks.filter((t) => matchesTaskDateFilter(t, "TODAY"));
  }, [tasks]);
  const pendingTasksCount = todayTasks.filter(
    (t) => t.employeeStatus !== "COMPLETED" && t.adminStatus !== "FINAL_COMPLETED"
  ).length;

  const totalPipelineRevenue = projects
    .filter((p) => p.isApproved && p.approvedAmount)
    .reduce((acc, p) => acc + (p.approvedAmount || 0), 0);

  const learningMasteredCount = learningItems.filter((i) => i.status === "COMPLETED").length;

  // Daily Productivity computation (Today vs Yesterday)
  const todayProductivity = useMemo(() => {
    return computeDailyProductivity(tasks, new Date());
  }, [tasks]);

  const yesterdayProductivity = useMemo(() => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return computeDailyProductivity(tasks, yesterday);
  }, [tasks]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-slate-400">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-3"></div>
        <span className="font-bold text-xs text-slate-300">
          Verifying security credentials...
        </span>
      </div>
    );
  }

  // If not authenticated -> Display Login Flow
  if (!currentUser) {
    return <LoginView onLogin={handleLogin} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center text-slate-500">
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3"></div>
        <span className="font-extrabold text-sm text-slate-700">
          Loading Harsh Studio Personal Workspace...
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col w-full">
      {/* Top Navbar with animated productivity & active metrics */}
      <Navbar
        currentUser={currentUser}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        activeRunningTask={activeRunningTask}
        onOpenTaskModal={() => {
          setTaskToEdit(null);
          setTaskModalInitialClientId("");
          setTaskModalInitialLearningItemId("");
          setTaskModalInitialProductIdeaId("");
          setIsTaskModalOpen(true);
        }}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        projectsCount={projects.length}
        pipelineValue={totalPipelineRevenue}
        pendingTasksCount={pendingTasksCount}
        learningMasteredCount={learningMasteredCount}
        todayProductivity={todayProductivity}
        yesterdayProductivity={yesterdayProductivity}
        onLogout={handleLogout}
      />

      {/* Main Workspace Area */}
      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-6">
        {/* 1. Tasks & Kanban Board */}
        {activeTab === "tasks" && (
          <TaskListView
            tasks={tasks}
            currentUser={currentUser}
            clients={clients}
            ideas={ideas}
            onSelectTask={handleSelectTask}
            onAddNewTask={() => {
              setTaskToEdit(null);
              setTaskModalInitialClientId("");
              setTaskModalInitialLearningItemId("");
              setTaskModalInitialProductIdeaId("");
              setIsTaskModalOpen(true);
            }}
            onEditTask={(task) => {
              setTaskToEdit(task);
              setIsTaskModalOpen(true);
            }}
            onDeleteTask={handleDeleteTask}
            onTimerAction={handleTimerAction}
            onAdminApprove={handleAdminApprove}
            onTaskStatusChange={handleTaskStatusChange}
          />
        )}

        {/* 2. Client Accounts */}
        {activeTab === "clients" && (
          <ClientsView
            clients={clients}
            currentUser={currentUser}
            onClientCreated={() => {
              fetchClients();
              fetchProjects();
            }}
            onOpenCreateTaskForClient={(clientId) => {
              setTaskToEdit(null);
              setTaskModalInitialClientId(clientId);
              setTaskModalInitialLearningItemId("");
              setTaskModalInitialProductIdeaId("");
              setIsTaskModalOpen(true);
            }}
          />
        )}

        {/* 3. Ongoing Projects & Client Discussions & SOW */}
        {activeTab === "projects" && (
          <ProjectsView
            projects={projects}
            clients={clients}
            onRefresh={() => {
              fetchProjects();
              fetchClients();
            }}
          />
        )}

        {/* 4. Recurring Tasks */}
        {activeTab === "recurring" && (
          <RecurringTasksView
            currentUser={currentUser}
            onOpenCreateModal={() => {
              setTaskToEdit(null);
              setTaskModalInitialClientId("");
              setTaskModalInitialLearningItemId("");
              setTaskModalInitialProductIdeaId("");
              setIsTaskModalOpen(true);
            }}
            onEditTemplate={(tpl) => {
              setTaskToEdit(tpl);
              setIsTaskModalOpen(true);
            }}
            onDeleteTemplate={handleDeleteTask}
            onRefreshTasks={fetchTasks}
          />
        )}

        {/* 5. Product Ideas & Execution Timeline */}
        {activeTab === "ideas" && (
          <ProductIdeasView
            ideas={ideas}
            onRefresh={() => fetchIdeas()}
            onDeleteIdea={handleDeleteIdea}
            onCreateTaskForIdea={(ideaId) => {
              setTaskToEdit(null);
              setTaskModalInitialClientId("");
              setTaskModalInitialLearningItemId("");
              setTaskModalInitialProductIdeaId(ideaId);
              setIsTaskModalOpen(true);
            }}
          />
        )}

        {/* 6. Learning Hub & Misc (AI, Flutter, Backend, etc.) */}
        {activeTab === "learning" && (
          <LearningHubView
            items={learningItems}
            ideas={ideas}
            onRefresh={() => fetchLearning()}
            onDeleteItem={handleDeleteLearningItem}
            onCreateTaskForTopic={(item) => {
              setTaskToEdit(null);
              setTaskModalInitialClientId("");
              setTaskModalInitialLearningItemId(item.id);
              setTaskModalInitialProductIdeaId("");
              setIsTaskModalOpen(true);
            }}
          />
        )}
      </main>

      {/* Task Modal */}
      <TaskModal
        isOpen={isTaskModalOpen}
        taskToEdit={taskToEdit}
        onClose={() => {
          setIsTaskModalOpen(false);
          setTaskToEdit(null);
          setTaskModalInitialClientId("");
          setTaskModalInitialLearningItemId("");
          setTaskModalInitialProductIdeaId("");
        }}
        currentUser={currentUser}
        allUsers={[currentUser]}
        clients={clients}
        initialClientId={taskModalInitialClientId}
        learningItems={learningItems}
        initialLearningItemId={taskModalInitialLearningItemId}
        ideas={ideas}
        initialProductIdeaId={taskModalInitialProductIdeaId}
        onTaskCreated={(savedTask?: Task, isEditing?: boolean) => {
          setTaskToEdit(null);
          if (savedTask) {
            if (isEditing) {
              setTasks((prev) => prev.map((t) => (t.id === savedTask.id ? savedTask : t)));
              if (selectedTaskIdRef.current === savedTask.id) {
                setSelectedTask(savedTask);
              }
            } else if (!savedTask.isRecurringTemplate) {
              setTasks((prev) => [savedTask, ...prev]);
            } else {
              fetchTasks();
            }
          } else {
            fetchTasks();
          }
        }}
        onRefreshClients={() => fetchClients()}
      />

      {/* Task Detail Drawer */}
      <TaskDetailDrawer
        task={selectedTask}
        onClose={handleCloseTaskDrawer}
        currentUser={currentUser}
        allUsers={[currentUser]}
        clients={clients}
        learningItems={learningItems}
        ideas={ideas}
        onTimerAction={handleTimerAction}
        onAdminApprove={handleAdminApprove}
        onAdminRevision={() => Promise.resolve()}
        onTaskUpdated={() => {
          fetchTasks();
        }}
        onDeleteTask={handleDeleteTask}
        onEditTask={(task) => {
          setTaskToEdit(task);
          setIsTaskModalOpen(true);
        }}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        currentUser={currentUser}
      />
    </div>
  );
}
