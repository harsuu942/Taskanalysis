import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const {
      role, // "ADMIN" | "EMPLOYEE"
      userId,
      employeeStatus, // "TODO" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED"
      adminStatus, // "PENDING_REVIEW" | "FINAL_COMPLETED" | "REVISION_REQUESTED"
    } = body;

    const task = await prisma.task.findUnique({
      where: { id: params.id },
      include: {
        timeLogs: {
          where: { isRunning: true },
        },
      },
    });

    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const updateData: any = {};
    const now = new Date();

    const closeRunningLogs = async () => {
      if (!task.isTimerRunning || task.timeLogs.length === 0) {
        if (task.isTimerRunning) {
          updateData.isTimerRunning = false;
          updateData.currentTimerStartedAt = null;
        }
        return;
      }
      updateData.isTimerRunning = false;
      updateData.currentTimerStartedAt = null;
      let addedSeconds = 0;
      await Promise.all(
        task.timeLogs.map((log) => {
          const start = new Date(log.startTime);
          const sessionSecs = Math.max(1, Math.floor((now.getTime() - start.getTime()) / 1000));
          addedSeconds += sessionSecs;
          return prisma.timeLog.update({
            where: { id: log.id },
            data: {
              endTime: now,
              isRunning: false,
              durationSeconds: sessionSecs,
            },
          });
        })
      );
      updateData.totalDurationSeconds = (task.totalDurationSeconds || 0) + addedSeconds;
    };

    // 1. Updating Employee Status
    if (employeeStatus) {
      updateData.employeeStatus = employeeStatus;

      if (employeeStatus === "TODO") {
        updateData.adminStatus = "NOT_SUBMITTED";
        await closeRunningLogs();
      } else if (employeeStatus === "COMPLETED") {
        updateData.adminStatus =
          role === "ADMIN" ? "FINAL_COMPLETED" : "PENDING_REVIEW";
        await closeRunningLogs();
      } else if (employeeStatus === "ON_HOLD") {
        updateData.adminStatus = "NOT_SUBMITTED";
        await closeRunningLogs();
      } else if (employeeStatus === "IN_PROGRESS") {
        updateData.adminStatus = "NOT_SUBMITTED";
        if (!task.isTimerRunning) {
          const targetUserId = userId || task.assignedToId || task.createdById;
          if (targetUserId) {
            const userExists = await prisma.user.findUnique({
              where: { id: targetUserId },
              select: { id: true },
            });
            if (userExists) {
              updateData.isTimerRunning = true;
              updateData.currentTimerStartedAt = now;
              await prisma.timeLog.create({
                data: {
                  taskId: task.id,
                  userId: userExists.id,
                  startTime: now,
                  isRunning: true,
                },
              });
            }
          }
        }
      }
    }

    // 2. Admin explicitly updating Admin Status (Final Approval / Revision Workflow)
    if (adminStatus && !employeeStatus) {
      if (role !== "ADMIN") {
        return NextResponse.json(
          { error: "Only Admin can approve or update Admin Status." },
          { status: 403 }
        );
      }

      updateData.adminStatus = adminStatus;

      if (adminStatus === "FINAL_COMPLETED") {
        updateData.employeeStatus = "COMPLETED";
        await closeRunningLogs();
      } else if (adminStatus === "REVISION_REQUESTED") {
        updateData.employeeStatus = "IN_PROGRESS";
      }
    }

    const updatedTask = await prisma.task.update({
      where: { id: params.id },
      data: updateData,
      include: {
        assignedTo: true,
        createdBy: true,
        timeLogs: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    // If this task belongs to a recurring series and was completed, sync sibling duplicates on the same date
    if (
      task.parentRecurringId &&
      task.startDate &&
      (updatedTask.employeeStatus === "COMPLETED" || updatedTask.adminStatus === "FINAL_COMPLETED")
    ) {
      try {
        const taskDayStart = new Date(task.startDate);
        taskDayStart.setHours(0, 0, 0, 0);
        const taskDayEnd = new Date(task.startDate);
        taskDayEnd.setHours(23, 59, 59, 999);

        await prisma.task.updateMany({
          where: {
            parentRecurringId: task.parentRecurringId,
            isRecurringTemplate: false,
            id: { not: task.id },
            startDate: { gte: taskDayStart, lte: taskDayEnd },
          },
          data: {
            employeeStatus: "COMPLETED",
            adminStatus: updatedTask.adminStatus,
            isTimerRunning: false,
          },
        });
      } catch (siblingErr) {
        console.error("Error syncing sibling recurring tasks:", siblingErr);
      }
    }

    return NextResponse.json({
      success: true,
      task: updatedTask,
      message: `Status successfully updated: Employee [${updatedTask.employeeStatus}], Admin [${updatedTask.adminStatus}]`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
