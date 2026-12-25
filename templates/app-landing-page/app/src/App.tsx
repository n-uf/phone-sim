// Teatide: a timer for six teas. One screen is the cup, the other the notes, a sheet that comes up over it.
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import light from "../assets/fonts/BricolageGrotesque_300Light.ttf";
import regular from "../assets/fonts/BricolageGrotesque_400Regular.ttf";
import strong from "../assets/fonts/BricolageGrotesque_600SemiBold.ttf";
import { Cup, type CupHandle } from "./Cup";
import { LIGHT, paperOf, REGULAR, STRONG } from "./look";
import { Notes } from "./Notes";
import { onAddress } from "./page";
import { clamp, FIRST, LONGEST, NOTES, SHORTEST, TEAS, type Note } from "./teas";

const FONTS = { [LIGHT]: light, [REGULAR]: regular, [STRONG]: strong };

export default function App() {
  const [ready] = useFonts(FONTS);
  const [writing, setWriting] = useState(false);
  const [notes, setNotes] = useState(NOTES);
  const [color, setColor] = useState<string>(TEAS[FIRST]?.color ?? "#d07c14");
  const cup = useRef<CupHandle>(null);

  useEffect(() => {
    if (!ready) return;
    return onAddress((address) => {
      const [screen, id, seconds] = address.split("/");
      setWriting(screen === "notes");
      const tea = TEAS.findIndex((one) => one.id === id);
      if (screen === "tea" && tea >= 0) cup.current?.pour(tea, seconds ? clamp(Number(seconds) || SHORTEST, SHORTEST, LONGEST) : TEAS[tea]?.time);
    });
  }, [ready]);

  const keep = useCallback((text: string) => {
    const now = cup.current?.now();
    if (now) setNotes((all): readonly Note[] => [{ ...now, day: "Today", text }, ...all]);
  }, []);
  const write = useCallback(() => setWriting(true), []);
  const done = useCallback(() => setWriting(false), []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={[styles.all, { backgroundColor: paperOf(color) }]}>
        {ready && <Cup ref={cup} covered={writing} onNotes={write} onColor={setColor} />}
        {ready && <Notes open={writing} notes={notes} color={color} onKeep={keep} onDone={done} />}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ all: { flex: 1, overflow: "hidden" } });
