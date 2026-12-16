import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.ClassWriter;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Rewrites NewPipeExtractor's Utils class so it runs on Android < 13.
 *
 * <p>Utils.encodeUrlUtf8 / decodeUrlUtf8 call
 * {@code URLEncoder.encode(String, Charset)} and
 * {@code URLDecoder.decode(String, Charset)}, platform methods that only exist
 * from API 33. Older devices throw {@code NoSuchMethodError}, which makes every
 * YouTube extraction fail.
 *
 * <p>This patcher swaps them for the API-1 overloads that take a charset name:
 *
 * <pre>
 *   getstatic StandardCharsets.UTF_8  →  ldc "UTF-8"
 *   encode(String, Charset)           →  encode(String, String)
 * </pre>
 *
 * Only those two methods are touched; the rest of the class is copied verbatim.
 *
 * <p>Usage: {@code java PatchNewPipe <input.jar> <output.jar>}
 */
public final class PatchNewPipe {

    private static final String TARGET_CLASS =
            "org/schabi/newpipe/extractor/utils/Utils.class";
    private static final String CHARSET_DESCRIPTOR =
            "(Ljava/lang/String;Ljava/nio/charset/Charset;)Ljava/lang/String;";
    private static final String NAME_DESCRIPTOR =
            "(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;";

    private PatchNewPipe() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("usage: PatchNewPipe <input.jar> <output.jar>");
            System.exit(2);
        }

        final File input = new File(args[0]);
        final File output = new File(args[1]);
        int patched = 0;

        try (ZipInputStream zin = new ZipInputStream(new FileInputStream(input));
             ZipOutputStream zout = new ZipOutputStream(new FileOutputStream(output))) {

            ZipEntry entry;
            while ((entry = zin.getNextEntry()) != null) {
                final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                final byte[] chunk = new byte[8192];
                int read;
                while ((read = zin.read(chunk)) > 0) {
                    buffer.write(chunk, 0, read);
                }

                byte[] data = buffer.toByteArray();
                if (TARGET_CLASS.equals(entry.getName())) {
                    data = patch(data);
                    patched++;
                }

                zout.putNextEntry(new ZipEntry(entry.getName()));
                zout.write(data);
                zout.closeEntry();
            }
        }

        if (patched == 0) {
            throw new IllegalStateException("Utils.class not found in " + input);
        }

        System.out.println("Patched " + patched + " class(es) -> " + output.getPath());
    }

    private static byte[] patch(byte[] original) {
        final ClassReader reader = new ClassReader(original);
        final ClassWriter writer = new ClassWriter(reader, ClassWriter.COMPUTE_MAXS);

        reader.accept(new ClassVisitor(Opcodes.ASM9, writer) {
            @Override
            public MethodVisitor visitMethod(
                    int access,
                    String name,
                    String descriptor,
                    String signature,
                    String[] exceptions) {

                final MethodVisitor next =
                        super.visitMethod(access, name, descriptor, signature, exceptions);

                if (!"encodeUrlUtf8".equals(name) && !"decodeUrlUtf8".equals(name)) {
                    return next;
                }

                return new MethodVisitor(Opcodes.ASM9, next) {
                    @Override
                    public void visitFieldInsn(
                            int opcode, String owner, String field, String fieldDescriptor) {
                        if (opcode == Opcodes.GETSTATIC
                                && "java/nio/charset/StandardCharsets".equals(owner)
                                && "UTF_8".equals(field)) {
                            super.visitLdcInsn("UTF-8");
                            return;
                        }
                        super.visitFieldInsn(opcode, owner, field, fieldDescriptor);
                    }

                    @Override
                    public void visitMethodInsn(
                            int opcode,
                            String owner,
                            String method,
                            String methodDescriptor,
                            boolean isInterface) {
                        final boolean netUrl =
                                "java/net/URLEncoder".equals(owner)
                                        || "java/net/URLDecoder".equals(owner);

                        if (netUrl && CHARSET_DESCRIPTOR.equals(methodDescriptor)) {
                            super.visitMethodInsn(
                                    opcode, owner, method, NAME_DESCRIPTOR, isInterface);
                            return;
                        }

                        super.visitMethodInsn(
                                opcode, owner, method, methodDescriptor, isInterface);
                    }
                };
            }
        }, 0);

        return writer.toByteArray();
    }
}
