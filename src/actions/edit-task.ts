"use server";

import { z } from "zod";
import { db } from "@/db";
import { auth } from "@/auth";
import type { Ticket } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import paths from "@/paths";

const editTaskSchema = z.object({
  id: z
    .string()
    .min(1, "Id is required")
    .max(50, "Id must be less than 50 characters"),
  title: z
    .string()
    .min(1, "Title is required")
    .max(500, "Title must be less than 500 characters"),
  description: z
    .string()
    .max(2000, "Description must be less than 2000 characters"),
  ticketType: z.string().min(1, "Ticket Type is required"),
  status: z.string().min(1, "Ticket Status is required"),
  assignedToId: z.string().optional(),
  dueDate: z.coerce.date({ error: "Must be a valid date" }),
});

interface EditTaskFormState {
  errors: {
    title?: string[];
    description?: string[];
    ticketType?: string[];
    status?: string[];
    assignedToId?: string[];
    dueDate?: string[];
    _form?: string[];
  };
}

export const editTask = async (
  formState: EditTaskFormState,
  formData: FormData
): Promise<EditTaskFormState> => {
  const rawData = {
    id: formData.get("id"),
    title: formData.get("title"),
    description: formData.get("description"),
    ticketType: formData.get("ticketType"),
    status: formData.get("status"),
    assignedToId: formData.get("assignedToId"),
    dueDate: formData.get("dueDate"),
  };

  console.log(rawData);

  const result = editTaskSchema.safeParse(rawData);

  if (!result.success) {
    const flattenedErrors = result.error.flatten().fieldErrors;
    return {
      errors: flattenedErrors,
    };
  }

  const session = await auth();

  if (!session?.user?.id) {
    console.log("No user session found");
    return {
      errors: {
        _form: ["You must be logged in to edit a task"],
      },
    };
  }

  let task: Ticket | null;

  try {
    task = await db.ticket.findFirst({ where: { id: result.data.id } });

    if (!task) {
      console.log("No task found with ID: ", result.data.id);
      return {
        errors: {
          _form: ["No task was found with this Id"],
        },
      };
    }

    if (task.createdBy !== session.user.id) {
      console.log(
        `User ${session.user.id} not authorized to edit task: ${result.data.id}`
      );
      return {
        errors: {
          _form: ["You are not authorized to edit this task"],
        },
      };
    }

    const assignedToId =
      rawData.assignedToId === "" || rawData.assignedToId === null
        ? undefined
        : result.data.assignedToId;

    task = await db.ticket.update({
      where: { id: result.data.id },
      data: {
        title: result.data.title,
        description: result.data.description,
        ticketType: result.data.ticketType,
        status: result.data.status,
        ...(assignedToId && { assignedToId }),
        dueDate: result.data.dueDate,
        updatedBy: session.user.id,
        updatedAt: new Date(),
      },
    });

    console.log("Task updated: ", task.id);
  } catch (error: unknown) {
    if (error instanceof Error) {
      return {
        errors: {
          _form: [error.message],
        },
      };
    }

    return {
      errors: {
        _form: ["An error occurred. Please try again later."],
      },
    };
  }

  revalidatePath(paths.home());
  revalidatePath(paths.tasksDueToday());
  revalidatePath(paths.tasksAssignedToMe());

  redirect(paths.home());
};
