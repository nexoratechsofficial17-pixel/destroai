import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { profileQuery } from "./queries";
import { isModelTier, type ModelTier } from "./models";

export function useModelChoice(initial?: string) {
  const { data } = useQuery(profileQuery);
  const [model, setModel] = useState<ModelTier>(isModelTier(initial) ? initial : "balanced");
  const [touched, setTouched] = useState(isModelTier(initial));
  useEffect(() => {
    if (!touched && data && isModelTier(data.default_model)) setModel(data.default_model);
  }, [data, touched]);
  return [
    model,
    (m: ModelTier) => {
      setTouched(true);
      setModel(m);
    },
  ] as const;
}
