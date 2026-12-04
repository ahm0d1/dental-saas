import { screen, waitFor } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function pickComboboxOption(
  user: UserEvent,
  comboboxName: RegExp | string,
  optionName: RegExp | string
) {
  const combo = screen.getByRole("combobox", { name: comboboxName });
  await user.click(combo);
  const option = await waitFor(() => screen.getByRole("option", { name: optionName }));
  await user.click(option);
}
