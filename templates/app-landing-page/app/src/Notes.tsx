// The notes: a sheet that comes up over the cup. One writes at its top, so no keyboard ever covers the line.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useCalm } from "./calm";
import { inkOf, paleOf, REGULAR, STRONG } from "./look";
import { clock, TEAS, type Note } from "./teas";

interface Props {
  readonly open: boolean;
  readonly notes: readonly Note[];
  readonly color: string;
  readonly onKeep: (text: string) => void;
  readonly onDone: () => void;
}

export function Notes({ open, notes, color, onKeep, onDone }: Props) {
  const { height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [there, setThere] = useState(open);
  const [writing, setWriting] = useState(false);
  const calm = useCalm();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const up = useRef(new Animated.Value(open ? 1 : 0)).current;

  useEffect(() => {
    if (open) setThere(true);
    else field.current?.blur();
    const move = Animated.timing(up, { toValue: open ? 1 : 0, duration: calm.current ? 0 : 550, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: Platform.OS !== "web" });
    move.start(({ finished }) => finished && setThere(open));
    return () => move.stop();
  }, [calm, open, up]);

  const keep = (): void => {
    if (text.trim() !== "") onKeep(text.trim());
    setText("");
    field.current?.blur();
    list.current?.scrollTo({ y: 0, animated: !calm.current });
  };
  if (!there && !open) return null;
  const ink = inkOf(color);

  return (
    <Animated.View style={[styles.sheet, { top: safe.top + 14, borderColor: paleOf(color, 0.24), transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] }]} aria-hidden={!open}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: ink }]} role="heading">Notes</Text>
        <Pressable onPress={onDone} role="button" style={styles.done}>
          <Text style={[styles.strong, { color: ink }]}>Done</Text>
        </Pressable>
      </View>
      <View style={[styles.write, { backgroundColor: paleOf(color, 0.1), borderColor: writing ? ink : paleOf(color, 0.1) }]}>
        <TextInput
          ref={field}
          style={[styles.field, { color: ink }]}
          value={text}
          onChangeText={setText}
          onSubmitEditing={keep}
          onFocus={() => setWriting(true)}
          onBlur={() => setWriting(false)}
          placeholder="How was it?"
          placeholderTextColor={paleOf(ink, 0.7)}
          aria-label="How was it?"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={80}
          submitBehavior="submit"
        />
        <Pressable onPress={keep} aria-label="Keep" role="button" style={[styles.keep, { backgroundColor: ink }]}>
          <Svg width={16} height={16} viewBox="0 0 16 16">
            <Path d="M8 3v10M3.500 8.500 8 13l4.500-4.500" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
      </View>
      <ScrollView ref={list} style={styles.list} contentContainerStyle={{ paddingBottom: safe.bottom + 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {notes.map((note, i) => {
          const tea = TEAS[note.tea];
          return tea ? (
            <View key={`${notes.length - i}`} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: paleOf(tea.color, 0.26) }]}>
              <View style={[styles.bead, { backgroundColor: tea.color }]} />
              <View style={styles.what}>
                <View style={styles.line}>
                  <Text style={[styles.strong, { color: ink }]}>{`${tea.name}, ${clock(note.time)}`}</Text>
                  <Text style={[styles.day, { color: ink }]}>{note.day}</Text>
                </View>
                <Text style={[styles.text, { color: ink }]}>{note.text}</Text>
              </View>
            </View>
          ) : null;
        })}
      </ScrollView>
    </Animated.View>
  );
}

const web = (style: object): object => (Platform.OS === "web" ? style : {});

const styles = StyleSheet.create({
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#fff", borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 28, paddingRight: 16, paddingTop: 18 },
  title: { fontFamily: STRONG, fontSize: 32, lineHeight: 36, letterSpacing: -0.8 },
  done: { padding: 12 },
  strong: { fontFamily: STRONG, fontSize: 17, lineHeight: 23, letterSpacing: -0.1 },
  write: { flexDirection: "row", alignItems: "center", height: 52, borderRadius: 26, marginTop: 12, marginHorizontal: 20, marginBottom: 8, paddingLeft: 16.5, paddingRight: 5.5, borderWidth: 1.5, ...web({ transitionProperty: "border-color", transitionDuration: "160ms" }) },
  field: { flex: 1, minWidth: 0, height: 48, fontFamily: REGULAR, fontSize: 17, ...web({ outlineStyle: "none" }) }, // the line around it says so
  keep: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  list: { flex: 1, paddingHorizontal: 28 },
  row: { flexDirection: "row", paddingVertical: 15 },
  bead: { width: 14, height: 14, borderRadius: 7, marginTop: 5, marginRight: 14 },
  what: { flex: 1 },
  line: { flexDirection: "row", justifyContent: "space-between" },
  day: { fontFamily: REGULAR, fontSize: 15, lineHeight: 23, opacity: 0.7 },
  text: { fontFamily: REGULAR, fontSize: 17, lineHeight: 24, marginTop: 2 },
});
